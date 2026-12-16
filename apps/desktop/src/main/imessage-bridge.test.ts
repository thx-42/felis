import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  appleDateToUnixMs,
  checkImessageAccess,
  createImessageBridgeLoop,
  pollMessagesDb,
  sendImessage,
} from "./imessage-bridge.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-imessage-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function seedChatDb(dbPath: string): void {
  const appleNs = BigInt(1_700_000_000 - 978_307_200) * 1_000_000_000n;
  const sql = [
    "CREATE TABLE handle (ROWID INTEGER PRIMARY KEY, id TEXT);",
    "CREATE TABLE chat (ROWID INTEGER PRIMARY KEY, guid TEXT, chat_identifier TEXT, display_name TEXT);",
    "CREATE TABLE message (ROWID INTEGER PRIMARY KEY, guid TEXT, text TEXT, date INTEGER, is_from_me INTEGER, handle_id INTEGER);",
    "CREATE TABLE chat_message_join (chat_id INTEGER, message_id INTEGER);",
    "CREATE TABLE chat_handle_join (chat_id INTEGER, handle_id INTEGER);",
    "INSERT INTO handle VALUES (1, '+33600000000'), (2, '+33611111111');",
    "INSERT INTO chat VALUES (1, 'chat-guid-1', '+33600000000', NULL), (2, 'chat-guid-2', 'group-2', 'Famille');",
    "INSERT INTO chat_handle_join VALUES (1, 1), (2, 1), (2, 2);",
    `INSERT INTO message VALUES (10, 'guid-1', 'Salut', ${appleNs}, 0, 1);`,
    "INSERT INTO message VALUES (11, 'guid-out', 'Moi', 0, 1, 1);",
    "INSERT INTO message VALUES (12, 'guid-empty', '   ', 0, 0, 1);",
    `INSERT INTO message VALUES (13, 'guid-group', 'Group hi', ${appleNs}, 0, 2);`,
    "INSERT INTO chat_message_join VALUES (1, 10), (1, 11), (1, 12), (2, 13);",
  ].join("\n");
  execFileSync("sqlite3", [dbPath, sql]);
}

test("converts Apple nanosecond dates to Unix milliseconds", () => {
  const unixSeconds = 1_700_000_000;
  const appleNs = String((unixSeconds - 978_307_200) * 1_000_000_000);
  expect(appleDateToUnixMs(Number(appleNs))).toBe(unixSeconds * 1000);
  expect(appleDateToUnixMs(appleNs)).toBe(unixSeconds * 1000);
  expect(appleDateToUnixMs("not-a-date")).toBe(0);
});

test("checks chat.db access and the Messages account on macOS only", async () => {
  expect(await checkImessageAccess({ platform: "linux" })).toEqual({
    supported: false,
    fullDiskAccess: false,
    messagesAccount: null,
  });
  let accountReads = 0;
  const readAccount = async () => {
    accountReads += 1;
    return "ada@icloud.com";
  };
  const dbPath = join(dir, "chat.db");
  expect(
    await checkImessageAccess({ platform: "darwin", dbPath, readAccount }),
  ).toEqual({ supported: true, fullDiskAccess: false, messagesAccount: null });
  expect(accountReads).toBe(0);
  await writeFile(dbPath, "");
  expect(
    await checkImessageAccess({ platform: "darwin", dbPath, readAccount }),
  ).toEqual({
    supported: true,
    fullDiskAccess: true,
    messagesAccount: "ada@icloud.com",
  });
  expect(accountReads).toBe(1);
});

test("reads new incoming messages from a real Messages database", async () => {
  const dbPath = join(dir, "chat.db");
  seedChatDb(dbPath);
  const first = await pollMessagesDb(dbPath, 0);
  expect(first.lastRowId).toBe(13);
  expect(first.messages).toEqual([
    {
      externalMessageId: "guid-1",
      externalChatId: "chat-guid-1",
      externalThreadId: "chat-guid-1",
      externalUserId: "+33600000000",
      externalLabel: "+33600000000",
      bodyText: "Salut",
      isGroup: false,
      sentAt: 1_700_000_000_000,
    },
    {
      externalMessageId: "guid-group",
      externalChatId: "chat-guid-2",
      externalThreadId: "chat-guid-2",
      externalUserId: "+33611111111",
      externalLabel: "+33611111111",
      bodyText: "Group hi",
      isGroup: true,
      sentAt: 1_700_000_000_000,
    },
  ]);
  const later = await pollMessagesDb(dbPath, 10);
  expect(later.messages.map((message) => message.externalMessageId)).toEqual([
    "guid-group",
  ]);
});

test("skips rows the shared schema rejects and still advances the cursor", async () => {
  const result = await pollMessagesDb("unused", 4, async () => [
    {
      rowId: 5,
      guid: "g-big",
      text: "x".repeat(20_001),
      date: 0,
      handleId: "+336",
      handleCount: 1,
    },
    {
      rowId: 6,
      guid: "g-ok",
      text: "ok",
      date: 0,
      handleId: "+336",
      handleCount: 1,
    },
  ]);
  expect(result.lastRowId).toBe(6);
  expect(result.messages.map((message) => message.externalMessageId)).toEqual([
    "g-ok",
  ]);
  expect(result.messages[0]?.externalChatId).toBe("+336");
});

test("sends iMessage through osascript argv without injecting text into the script", async () => {
  const calls: { file: string; args: readonly string[] }[] = [];
  const recipient = "+33600000000";
  const text = 'Bonjour "Léo"\n& (do shell script "rm -rf /")';
  await sendImessage(recipient, text, async (file, args) => {
    calls.push({ file, args });
    return { stdout: "" };
  });
  const call = calls[0];
  expect(call?.file).toBe("osascript");
  const args = call?.args ?? [];
  expect(args[0]).toBe("-e");
  const script = args[1] ?? "";
  expect(script).toContain("on run argv");
  expect(script).toContain("item 2 of argv");
  expect(script).not.toContain(recipient);
  expect(script).not.toContain("Bonjour");
  expect(script).not.toContain("rm -rf");
  expect(args.slice(2)).toEqual(["--", recipient, text]);
  await expect(sendImessage("-e", "beep")).rejects.toThrow(
    "recipient and text are required",
  );
});

type RecordedRequest = {
  url: string;
  method: string;
  auth: string | null;
  body: unknown;
};

type FetchMock = (input: string, init?: RequestInit) => Promise<Response>;

const outboxItems = [
  {
    id: "o-1",
    externalChatId: "+33600000001",
    bodyText: "Réponse",
    attachments: [],
    createdAt: 1,
  },
  {
    id: "o-2",
    externalChatId: "+33600000002",
    bodyText: "Échec",
    attachments: [],
    createdAt: 2,
  },
];

function recordingFetch(
  requests: RecordedRequest[],
  outboxPolls: unknown[][],
): FetchMock {
  return async (input, init) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? "GET",
      auth: new Headers(init?.headers).get("authorization"),
      body:
        init?.body === undefined ? undefined : JSON.parse(String(init.body)),
    });
    if (!url.endsWith("/outbox")) return new Response("{}", { status: 200 });
    return new Response(JSON.stringify(outboxPolls.shift() ?? []), {
      status: 200,
    });
  };
}

test("runs a tick: posts incoming, sends outbox and acknowledges both results", async () => {
  const requests: RecordedRequest[] = [];
  const sent: [string, string][] = [];
  const sinceValues: number[] = [];
  const loop = createImessageBridgeLoop({
    origin: "https://felis.test",
    connectionId: "conn-1",
    machineToken: "tok-123",
    dbPath: "unused.db",
    readRows: async (_dbPath, since) => {
      sinceValues.push(since);
      return since === 0
        ? [
            {
              rowId: 10,
              guid: "g-1",
              text: "Salut",
              date: 0,
              handleId: "+33600000000",
              chatId: "chat-1",
              handleCount: 1,
            },
          ]
        : [];
    },
    send: async (recipient, text) => {
      sent.push([recipient, text]);
      if (text === "Échec") throw new Error("Messages is not responding");
    },
    fetch: recordingFetch(requests, [outboxItems]),
  });
  await loop.tick();
  await loop.tick();
  expect(sinceValues).toEqual([0, 10]);
  expect(sent).toEqual([
    ["+33600000001", "Réponse"],
    ["+33600000002", "Échec"],
  ]);
  const base = "https://felis.test/gateway/imessage/conn-1";
  expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
    `POST ${base}/incoming`,
    `GET ${base}/outbox`,
    `POST ${base}/ack`,
    `POST ${base}/ack`,
    `GET ${base}/outbox`,
  ]);
  expect(requests.every((r) => r.auth === "Bearer tok-123")).toBe(true);
  expect(requests[0]?.body).toMatchObject({
    externalMessageId: "g-1",
    externalChatId: "chat-1",
    bodyText: "Salut",
    sentAt: 978_307_200_000,
  });
  expect(requests[2]?.body).toEqual({ id: "o-1", status: "sent" });
  expect(requests[3]?.body).toEqual({
    id: "o-2",
    status: "failed",
    error: "Messages is not responding",
  });
});
