import type { ImapSensorConfig } from "@felis/shared";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { AppError } from "../errors.ts";

export type MailAttachment = {
  read?: () => Promise<Uint8Array | undefined>;
  filename: string;
  contentType: string;
  size: number;
};

export type Mail = {
  uid: number;
  messageId: string | null;
  from: string;
  to: string;
  subject: string;
  date: string | null;
  text: string;
  attachments: MailAttachment[];
};

/** Where the last check stopped. */
export type ImapState = { uidValidity: string; lastUid: number };

/** The config with its password already taken from the vault. */
export type ImapConnection = Omit<
  ImapSensorConfig,
  "password" | "kind" | "everyMinutes"
> & { password: string };

/** The connection of an IMAP sensor, its password taken from the vault. */
export function imapConnection(
  config: ImapSensorConfig,
  password: string,
): ImapConnection {
  const { host, port, secure, user, mailbox } = config;
  return { host, port, secure, user, password, mailbox };
}

const defaultMax = 20;
const maxTextLength = 100_000;
/** Raw message cap before parsing, so a giant attachment cannot exhaust memory. */
export const maxMessageBytes = 2 * 1024 * 1024;
const timeoutMs = 30_000;

type FetchQuery = {
  uid?: boolean;
  size?: boolean;
  source?: boolean | { maxLength?: number; start?: number };
};

type FetchedMessage = {
  uid: number;
  size?: number | undefined;
  source?: Buffer | undefined;
};

type MailboxInfo = {
  uidValidity: bigint;
  uidNext: number;
  exists: number;
};

/** The part of ImapFlow the reader needs; tests can supply a light client. */
export type MailClient = {
  readonly usable: boolean;
  connect(): Promise<void>;
  mailboxOpen(mailbox: string): Promise<MailboxInfo>;
  fetch(
    range: string,
    query: FetchQuery,
    options?: { uid?: boolean },
  ): AsyncIterable<FetchedMessage>;
  logout(): Promise<void>;
};

/** A client that can also search by date, to take back older mails. */
export type SearchClient = MailClient & {
  search(
    query: { since: Date },
    options: { uid: true },
  ): Promise<number[] | false | undefined>;
};

export function createClient(connection: ImapConnection): SearchClient {
  return new ImapFlow({
    host: connection.host,
    port: connection.port,
    secure: connection.secure,
    auth: { user: connection.user, pass: connection.password },
    clientInfo: { name: "felis" },
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
    maxLineLength: 256 * 1024,
    maxLiteralSize: maxMessageBytes,
    // imapflow must never log: its traces can carry the password.
    logger: false,
  });
}

export function unreachable(host: string, cause: unknown): AppError {
  return new AppError("IMAP_UNREACHABLE", "common:errors.imapUnreachable", {
    params: { host },
    cause,
  });
}

function isMissingMailbox(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "mailboxMissing" in error &&
    error.mailboxMissing === true
  );
}

function mailboxError(connection: ImapConnection, cause: unknown): AppError {
  if (isMissingMailbox(cause)) {
    return new AppError("IMAP_NO_MAILBOX", "common:errors.imapNoMailbox", {
      params: { mailbox: connection.mailbox },
      cause,
    });
  }
  return unreachable(connection.host, cause);
}

function addressesText(
  value: { text: string } | { text: string }[] | undefined,
): string {
  if (!value) {
    return "";
  }
  const addresses = Array.isArray(value) ? value : [value];
  return addresses.map((address) => address.text).join(", ");
}

async function parseMail(uid: number, source: Buffer): Promise<Mail> {
  const parsed = await simpleParser(source);
  return {
    uid,
    messageId: parsed.messageId ?? null,
    from: parsed.from?.text ?? "",
    to: addressesText(parsed.to),
    subject: parsed.subject ?? "",
    date: parsed.date ? parsed.date.toISOString() : null,
    text: (parsed.text ?? "").slice(0, maxTextLength),
    attachments: parsed.attachments.map((attachment) =>
      Object.defineProperty(
        {
          filename: attachment.filename ?? "",
          contentType: attachment.contentType,
          size: attachment.size,
        },
        "read",
        { value: async () => attachment.content },
      ),
    ),
  };
}

type MessageMeta = { uid: number; size?: number | undefined };

/** Reads sizes first, without downloading any body. */
async function newMessages(
  client: MailClient,
  lastUid: number,
  max: number,
): Promise<MessageMeta[]> {
  const found: MessageMeta[] = [];
  // A UID range such as `n:*` also returns the last message when it is older
  // than `n`, so every message is checked against `lastUid` as well.
  for await (const message of client.fetch(
    `${lastUid + 1}:*`,
    { uid: true, size: true },
    { uid: true },
  )) {
    if (message.uid <= lastUid) continue;
    found.push({ uid: message.uid, size: message.size });
    if (found.length >= max) break;
  }
  return found;
}

async function sourceOf(
  client: MailClient,
  uid: number,
): Promise<Buffer | undefined> {
  for await (const message of client.fetch(
    `${uid}:${uid}`,
    { uid: true, source: { maxLength: maxMessageBytes } },
    { uid: true },
  )) {
    if (message.uid === uid) return message.source;
  }
  return undefined;
}

export async function readOne(
  client: MailClient,
  meta: MessageMeta,
): Promise<Mail | null> {
  if (meta.size !== undefined && meta.size > maxMessageBytes) return null;
  const source = await sourceOf(client, meta.uid);
  if (!source) {
    throw new Error("IMAP server returned a message without its source.");
  }
  if (source.length > maxMessageBytes) return null;
  return parseMail(meta.uid, source);
}

async function readNewMails(
  client: MailClient,
  lastUid: number,
  max: number,
): Promise<{ mails: Mail[]; lastUid: number; tooLarge: number }> {
  const mails: Mail[] = [];
  let tooLarge = 0;
  let last = lastUid;
  // Oversized messages are skipped but still move the cursor past them.
  for (const meta of await newMessages(client, lastUid, max)) {
    const mail = await readOne(client, meta);
    last = meta.uid;
    if (mail) mails.push(mail);
    else tooLarge += 1;
  }
  return { mails, lastUid: last, tooLarge };
}

export async function openMailbox(
  client: MailClient,
  connection: ImapConnection,
): Promise<MailboxInfo> {
  try {
    return await client.mailboxOpen(connection.mailbox);
  } catch (error) {
    throw mailboxError(connection, error);
  }
}

/**
 * New mails since `state`. Without a state, or when UIDVALIDITY changed, it only
 * records where the mailbox is now and returns no mail: old mails never trigger.
 * At most `max` mails (default 20), oldest first; the state then stops after the last one returned.
 */
export async function fetchNewMail(
  connection: ImapConnection,
  state: ImapState | null,
  options?: {
    max?: number;
    createClient?: (connection: ImapConnection) => MailClient;
  },
): Promise<{ state: ImapState; mails: Mail[]; tooLarge?: number }> {
  const max = options?.max ?? defaultMax;
  const client = (options?.createClient ?? createClient)(connection);
  try {
    try {
      await client.connect();
    } catch (error) {
      throw unreachable(connection.host, error);
    }
    const mailbox = await openMailbox(client, connection);
    const uidValidity = String(mailbox.uidValidity);
    if (!state || state.uidValidity !== uidValidity) {
      // Only remember where the mailbox is; existing mails must never trigger.
      return {
        state: { uidValidity, lastUid: mailbox.uidNext - 1 },
        mails: [],
      };
    }
    const read = await readNewMails(client, state.lastUid, max);
    const { lastUid, ...found } = read;
    return { state: { uidValidity, lastUid }, ...found };
  } finally {
    // A failed connect leaves nothing to log out; calling it would hide the real error.
    if (client.usable) {
      await client.logout();
    }
  }
}

/** Connects and counts the mailbox's messages: the "Test" button. */
export async function testMailbox(
  connection: ImapConnection,
): Promise<{ messages: number }> {
  const client = createClient(connection);
  try {
    try {
      await client.connect();
    } catch (error) {
      throw unreachable(connection.host, error);
    }
    const mailbox = await openMailbox(client, connection);
    return { messages: mailbox.exists };
  } finally {
    if (client.usable) {
      await client.logout();
    }
  }
}
