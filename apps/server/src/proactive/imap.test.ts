import { execFile } from "node:child_process";
import { connect } from "node:net";
import { promisify } from "node:util";
import { ImapFlow } from "imapflow";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { AppError } from "../errors.ts";
import {
  fetchNewMail,
  type ImapConnection,
  type ImapState,
  type MailClient,
  maxMessageBytes,
  testMailbox,
} from "./imap.ts";

const run = promisify(execFile);
const enabled = process.env.FELIS_TEST_DOCKER === "1";
const image = "greenmail/standalone:2.1.3";
const greenmailOptions = [
  "-Dgreenmail.setup.test.imap",
  "-Dgreenmail.hostname=0.0.0.0",
  "-Dgreenmail.auth.disabled",
  "-Dgreenmail.verbose=false",
].join(" ");

/** A raw RFC 822 message, with the CRLF line ends IMAP expects. */
function message(text: string): string {
  return `${text.trim().replace(/\r?\n/g, "\r\n")}\r\n`;
}

const hello = message(`
From: Bob <bob@example.com>
To: teo@example.com
Subject: Hello
Message-ID: <hello@example.com>
Date: Wed, 03 Dec 2025 10:00:00 +0000
Content-Type: text/plain; charset=utf-8

Bonjour Teo`);

const withAttachment = message(`
From: Alice <alice@example.com>
To: teo@example.com
Subject: With attachment
Message-ID: <with-attachment@example.com>
Date: Wed, 03 Dec 2025 11:00:00 +0000
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="b1"

--b1
Content-Type: text/plain; charset=utf-8

Here is the file.
--b1
Content-Type: text/plain; name="notes.txt"
Content-Disposition: attachment; filename="notes.txt"
Content-Transfer-Encoding: base64

aGVsbG8=
--b1--`);

const firstNew = message(`
From: Carol <carol@example.com>
To: teo@example.com
Subject: First
Message-ID: <first@example.com>
Date: Wed, 03 Dec 2025 12:00:00 +0000
Content-Type: text/plain; charset=utf-8

One`);

const secondNew = message(`
From: Dave <dave@example.com>
To: teo@example.com
Subject: Second
Message-ID: <second@example.com>
Date: Wed, 03 Dec 2025 13:00:00 +0000
Content-Type: text/plain; charset=utf-8

Two`);

function clientFor(connection: ImapConnection): ImapFlow {
  return new ImapFlow({
    host: connection.host,
    port: connection.port,
    secure: connection.secure,
    auth: { user: connection.user, pass: connection.password },
    logger: false,
  });
}

async function withClient<T>(
  connection: ImapConnection,
  action: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  const client = clientFor(connection);
  try {
    await client.connect();
    return await action(client);
  } finally {
    if (client.usable) {
      await client.logout();
    }
  }
}

/** Docker publishes the port before the JVM answers, so wait for the IMAP greeting. */
async function waitForImap(port: number): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const ready = await new Promise<boolean>((resolve) => {
      const socket = connect({ host: "127.0.0.1", port });
      const timer = setTimeout(() => {
        socket.destroy();
        resolve(false);
      }, 1000);
      const settle = (value: boolean) => {
        clearTimeout(timer);
        socket.destroy();
        resolve(value);
      };
      socket.once("data", (data) => settle(data.toString().startsWith("* OK")));
      socket.once("error", () => settle(false));
    });
    if (ready) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`GreenMail did not answer on port ${port}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

async function startGreenMail(): Promise<{ id: string; port: number }> {
  const { stdout } = await run("docker", [
    "run",
    "-d",
    "--rm",
    "-p",
    "0:3143",
    "-e",
    `GREENMAIL_OPTS=${greenmailOptions}`,
    image,
  ]);
  const id = stdout.trim();
  const { stdout: portOutput } = await run("docker", ["port", id, "3143"]);
  const port = Number(/:(\d+)\s*$/m.exec(portOutput)?.[1]);
  await waitForImap(port);
  return { id, port };
}

let containerId = "";
let connection: ImapConnection;
let state: ImapState | null = null;
let appended = 0;

async function append(...messages: string[]): Promise<void> {
  await withClient(connection, async (client) => {
    for (const raw of messages) {
      await client.append("INBOX", Buffer.from(raw));
    }
  });
  appended += messages.length;
}

async function recordsInitialPosition(): Promise<void> {
  const result = await fetchNewMail(connection, null);
  expect(result.mails).toEqual([]);
  expect(result.state.uidValidity).not.toBe("");
  state = result.state;
}

async function returnsNewMails(): Promise<void> {
  await append(hello, withAttachment);
  const result = await fetchNewMail(connection, state);
  const [firstMail, secondMail] = result.mails;
  expect(result.mails).toHaveLength(2);
  expect(firstMail?.subject).toBe("Hello");
  expect(firstMail?.from).toContain("bob@example.com");
  expect(firstMail?.to).toBe("teo@example.com");
  expect(firstMail?.text.trim()).toBe("Bonjour Teo");
  expect(firstMail?.messageId).toBe("<hello@example.com>");
  expect(firstMail?.date).toBe("2025-12-03T10:00:00.000Z");
  expect(secondMail?.subject).toBe("With attachment");
  expect(secondMail?.text.trim()).toBe("Here is the file.");
  expect(secondMail?.attachments).toEqual([
    { filename: "notes.txt", contentType: "text/plain", size: 5 },
  ]);
  expect(secondMail?.uid).toBeGreaterThan(firstMail?.uid ?? 0);
  state = result.state;
}

async function marksNothingAsSeen(): Promise<void> {
  const flags = await withClient(connection, async (client) => {
    await client.mailboxOpen("INBOX");
    const messages = await client.fetchAll("1:*", { flags: true });
    return messages.map((entry) => entry.flags ?? new Set<string>());
  });
  expect(flags.every((entry) => !entry.has("\\Seen"))).toBe(true);
}

async function keepsSameState(): Promise<void> {
  const result = await fetchNewMail(connection, state);
  expect(result.mails).toEqual([]);
  expect(result.state).toEqual(state);
  state = result.state;
}

async function paginates(): Promise<void> {
  await append(firstNew, secondNew);
  const batch = await fetchNewMail(connection, state, { max: 1 });
  expect(batch.mails.map((mail) => mail.subject)).toEqual(["First"]);
  const rest = await fetchNewMail(connection, batch.state, { max: 1 });
  expect(rest.mails.map((mail) => mail.subject)).toEqual(["Second"]);
  state = rest.state;
}

async function resetsOnUidValidity(): Promise<void> {
  const result = await fetchNewMail(connection, {
    uidValidity: "0",
    lastUid: 0,
  });
  expect(result.mails).toEqual([]);
  expect(result.state.uidValidity).not.toBe("0");
  expect(result.state.lastUid).toBe(state?.lastUid);
  state = result.state;
}

async function reportsErrors(): Promise<void> {
  const badPort = await fetchNewMail({ ...connection, port: 1 }, null).catch(
    (error: unknown) => error,
  );
  expect(badPort).toBeInstanceOf(AppError);
  expect(badPort).toMatchObject({ code: "IMAP_UNREACHABLE" });

  const badFolder = await fetchNewMail(
    { ...connection, mailbox: "Missing" },
    null,
  ).catch((error: unknown) => error);
  expect(badFolder).toBeInstanceOf(AppError);
  expect(badFolder).toMatchObject({ code: "IMAP_NO_MAILBOX" });
}

async function countsMessages(): Promise<void> {
  expect(await testMailbox(connection)).toEqual({ messages: appended });
}

test("skips an oversized message by its size and caps the raw source fetched", async () => {
  const raw = Buffer.from(
    message(`
From: Bob <bob@example.com>
To: teo@example.com
Subject: Small
Message-ID: <small@example.com>
Content-Type: text/plain; charset=utf-8

Hello`),
  );
  const fetchedUids: number[] = [];
  const maxLengths: number[] = [];
  const client: MailClient = {
    usable: true,
    connect: async () => undefined,
    mailboxOpen: async () => ({ uidValidity: 42n, uidNext: 3, exists: 2 }),
    logout: async () => undefined,
    fetch: async function* (range, query) {
      if (query.size) {
        yield { uid: 1, size: maxMessageBytes + 1 };
        yield { uid: 2, size: raw.length };
        return;
      }
      const uid = Number(range.split(":")[0]);
      fetchedUids.push(uid);
      maxLengths.push(
        typeof query.source === "object" && query.source
          ? (query.source.maxLength ?? 0)
          : 0,
      );
      if (uid === 2) yield { uid, source: raw };
    },
  };
  const connection: ImapConnection = {
    host: "imap.example.test",
    port: 993,
    secure: true,
    user: "teo@example.com",
    password: "secret",
    mailbox: "INBOX",
  };
  const result = await fetchNewMail(
    connection,
    { uidValidity: "42", lastUid: 0 },
    { createClient: () => client },
  );
  expect(result.mails.map((mail) => mail.subject)).toEqual(["Small"]);
  expect(result.state).toEqual({ uidValidity: "42", lastUid: 2 });
  expect(fetchedUids).toEqual([2]);
  expect(maxLengths).toEqual([maxMessageBytes]);
});

describe.skipIf(!enabled)("IMAP mailbox, on a real GreenMail server", () => {
  beforeAll(async () => {
    const started = await startGreenMail();
    containerId = started.id;
    connection = {
      host: "127.0.0.1",
      port: started.port,
      secure: false,
      user: "teo@example.com",
      password: "secret",
      mailbox: "INBOX",
    };
  }, 180_000);

  afterAll(async () => {
    if (containerId) {
      await run("docker", ["stop", containerId]);
    }
  });

  test(
    "records where the mailbox is without returning old mail",
    recordsInitialPosition,
  );
  test(
    "returns new mails once, oldest first, with their content",
    returnsNewMails,
  );
  test("does not mark the fetched mails as seen", marksNothingAsSeen);
  test("keeps the same state when nothing new arrived", keepsSameState);
  test("returns at most max mails and resumes after the last one", paginates);
  test(
    "resets on a new UIDVALIDITY without returning mail",
    resetsOnUidValidity,
  );
  test("reports an unreachable server and a missing folder", reportsErrors);
  test("counts the mailbox's messages", countsMessages);
});
