import { execFile } from "node:child_process";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  type ImessageBridgeAck,
  type ImessageBridgeIncoming,
  type ImessageBridgeOutboxItem,
  imessageBridgeAckSchema,
  imessageBridgeIncomingSchema,
  imessageBridgeOutboxItemSchema as outboxSchema,
} from "@felis/shared";
import { z } from "zod";
import {
  type BridgeFile,
  decodeInlineFile,
  sendImessageFile,
} from "./imessage-files.ts";
import { logger } from "./log.ts";

const run = promisify(execFile);
const appleEpochSeconds = 978_307_200;
export function appleDateToUnixMs(value: number | string): number {
  const nanoseconds = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(nanoseconds)) return 0;
  const seconds = nanoseconds / 1_000_000_000 + appleEpochSeconds;
  return Math.max(0, Math.round(seconds * 1000));
}

export class ImessageBridgeError extends Error {
  name = "ImessageBridgeError";
}

export type ImessageAccess = {
  supported: boolean;
  fullDiskAccess: boolean;
  messagesAccount: string | null;
};
const chatDbPath = () => join(homedir(), "Library", "Messages", "chat.db");

async function canReadFile(path: string): Promise<boolean> {
  const file = await open(path, "r").catch((error: unknown) => {
    logger.warn({ err: error }, "Messages database is not readable");
    return null;
  });
  await file?.close();
  return file !== null;
}

const accountsScript =
  'tell application "Messages"\n  set ids to {}\n  repeat with a in accounts\n    set end of ids to (id of a as text)\n  end repeat\n  return ids\nend tell';

async function readMessagesAccount(): Promise<string | null> {
  try {
    const { stdout } = await run("osascript", ["-e", accountsScript], {
      timeout: 5000,
    });
    const first = stdout.trim().split(",")[0]?.trim() ?? "";
    return first.replace(/^[^:@\s]+:/, "").trim() || null;
  } catch (error) {
    logger.warn({ err: error }, "could not read the Messages account");
    return null;
  }
}

export async function checkImessageAccess(
  deps: {
    platform?: NodeJS.Platform;
    dbPath?: string;
    readAccount?: () => Promise<string | null>;
  } = {},
): Promise<ImessageAccess> {
  if ((deps.platform ?? process.platform) !== "darwin") {
    return { supported: false, fullDiskAccess: false, messagesAccount: null };
  }
  const fullDiskAccess = await canReadFile(deps.dbPath ?? chatDbPath());
  const readAccount = deps.readAccount ?? readMessagesAccount;
  const messagesAccount = fullDiskAccess ? await readAccount() : null;
  return { supported: true, fullDiskAccess, messagesAccount };
}

export type ReadRows = (db: string, since: number) => Promise<unknown[]>;

const rawMessageRowSchema = z.object({
  rowId: z.coerce.number().int().nonnegative(),
  guid: z.string().nullish(),
  text: z.string().nullish(),
  date: z.union([z.number(), z.string()]),
  handleId: z.string().nullish(),
  chatId: z.string().nullish(),
  chatName: z.string().nullish(),
  handleCount: z.coerce.number().int().nonnegative().nullish(),
});
type RawRow = z.infer<typeof rawMessageRowSchema>;

const messageRowsQuery = (since: number) =>
  `SELECT m.ROWID AS rowId, m.guid AS guid, m.text AS text, m.date AS date, h.id AS handleId, COALESCE(c.guid, c.chat_identifier, h.id) AS chatId, c.display_name AS chatName, (SELECT COUNT(*) FROM chat_handle_join chj WHERE chj.chat_id = c.ROWID) AS handleCount FROM message m JOIN handle h ON h.ROWID = m.handle_id LEFT JOIN chat_message_join cmj ON cmj.message_id = m.ROWID LEFT JOIN chat c ON c.ROWID = cmj.chat_id WHERE m.is_from_me = 0 AND m.date IS NOT NULL AND m.text IS NOT NULL AND TRIM(m.text) <> '' AND m.ROWID > ${since} ORDER BY m.ROWID ASC LIMIT 100`;

export const readMessageRowsFromSqlite: ReadRows = async (db, since) => {
  const rowId = z.number().int().nonnegative().parse(since);
  const args = ["-readonly", "-json", db, messageRowsQuery(rowId)];
  const { stdout } = await run("sqlite3", args, {
    maxBuffer: 16 * 1024 * 1024,
  });
  const trimmed = stdout.trim();
  return trimmed === "" ? [] : z.array(z.unknown()).parse(JSON.parse(trimmed));
};

function rowToIncoming(row: RawRow): ImessageBridgeIncoming | null {
  const handleId = row.handleId?.trim() ?? "";
  const text = row.text ?? "";
  if (handleId === "" || text.trim() === "") return null;
  const chatId = (row.chatId ?? "").trim() || handleId;
  const chatName = row.chatName?.trim() ?? "";
  const parsed = imessageBridgeIncomingSchema.safeParse({
    externalMessageId: (row.guid ?? "").trim() || `imessage-row-${row.rowId}`,
    externalChatId: chatId,
    externalThreadId: chatId,
    externalUserId: handleId,
    externalLabel: handleId,
    bodyText: text,
    isGroup:
      (row.handleCount ?? 0) > 1 || (chatName !== "" && chatName !== handleId),
    sentAt: appleDateToUnixMs(row.date),
  });
  if (!parsed.success) {
    logger.warn({ rowId: row.rowId }, "skipping invalid iMessage row");
  }
  return parsed.success ? parsed.data : null;
}

export async function pollMessagesDb(
  dbPath: string,
  sinceRowId: number,
  readRows: ReadRows = readMessageRowsFromSqlite,
): Promise<{
  messages: ImessageBridgeIncoming[];
  lastRowId: number;
}> {
  const rawRows = await readRows(dbPath, sinceRowId);
  const rows = rawRows.map((raw) => rawMessageRowSchema.parse(raw));
  const lastRowId = Math.max(sinceRowId, ...rows.map((row) => row.rowId));
  const messages = rows
    .map(rowToIncoming)
    .filter((message): message is ImessageBridgeIncoming => message !== null);
  return { messages, lastRowId };
}

type Runner = (file: string, args: readonly string[]) => Promise<unknown>;

const defaultRun: Runner = (file, args) =>
  run(file, [...args], { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 });

const sendScript =
  'on run argv\n  set targetId to item 1 of argv as text\n  set messageText to item 2 of argv as text\n  tell application "Messages"\n    set targetService to first service whose service type = iMessage\n    set targetBuddy to buddy targetId of targetService\n    send messageText to targetBuddy\n  end tell\nend run';

export async function sendImessage(
  recipient: string,
  bodyText: string,
  runner: Runner = defaultRun,
): Promise<void> {
  const target = recipient.trim();
  if (target === "" || target.startsWith("-") || bodyText.trim() === "") {
    throw new ImessageBridgeError("recipient and text are required");
  }
  await runner("osascript", ["-e", sendScript, "--", target, bodyText]);
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;
export type BridgeSend = (recipient: string, text: string) => Promise<void>;
export type BridgeSendFile = (
  recipient: string,
  file: BridgeFile,
) => Promise<void>;

type LoopState = {
  url: (path: string) => string;
  headers: Record<string, string>;
  doFetch: FetchFn;
  send: BridgeSend;
  sendFile: BridgeSendFile;
  read: ReadRows;
  dbPath: string;
  since: number;
  timer: ReturnType<typeof setInterval> | undefined;
  running: boolean;
};

function ensureOk(response: Response, path: string): void {
  if (!response.ok) {
    throw new ImessageBridgeError(`${path} HTTP ${response.status}`);
  }
}

async function postBridge(
  state: LoopState,
  path: "incoming" | "ack",
  body: unknown,
): Promise<void> {
  const response = await state.doFetch(state.url(path), {
    method: "POST",
    headers: state.headers,
    body: JSON.stringify(body),
  });
  ensureOk(response, path);
}

async function deliverOutbox(
  state: LoopState,
  item: ImessageBridgeOutboxItem,
): Promise<void> {
  let ack: ImessageBridgeAck;
  try {
    const files = item.attachments.flatMap((attachment) => {
      const file = decodeInlineFile(attachment);
      return file ? [file] : [];
    });
    if (item.bodyText.trim() !== "" || files.length === 0) {
      await state.send(item.externalChatId, item.bodyText);
    }
    for (const file of files) {
      await state.sendFile(item.externalChatId, file);
    }
    ack = { id: item.id, status: "sent" };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    ack = { id: item.id, status: "failed", error: detail.slice(0, 2000) };
  }
  await postBridge(state, "ack", imessageBridgeAckSchema.parse(ack));
}

async function tickBridge(state: LoopState): Promise<void> {
  const polled = await pollMessagesDb(state.dbPath, state.since, state.read);
  for (const message of polled.messages) {
    await postBridge(state, "incoming", message);
  }
  state.since = polled.lastRowId;
  const response = await state.doFetch(state.url("outbox"), {
    headers: state.headers,
  });
  ensureOk(response, "outbox");
  const outbox = z.array(outboxSchema).parse(await response.json());
  for (const item of outbox) await deliverOutbox(state, item);
}

async function runBridge(state: LoopState): Promise<void> {
  if (state.running) return;
  state.running = true;
  await tickBridge(state).catch((error: unknown) => {
    logger.warn({ err: error }, "iMessage bridge tick failed");
  });
  state.running = false;
}

export function createImessageBridgeLoop(config: {
  origin: string;
  connectionId: string;
  machineToken: string;
  dbPath?: string;
  sinceRowId?: number;
  pollIntervalMs?: number;
  readRows?: ReadRows;
  send?: BridgeSend;
  sendFile?: BridgeSendFile;
  fetch?: FetchFn;
}) {
  const base = `/gateway/imessage/${encodeURIComponent(config.connectionId)}`;
  const state: LoopState = {
    url: (path) => new URL(`${base}/${path}`, config.origin).toString(),
    headers: {
      authorization: `Bearer ${config.machineToken}`,
      "content-type": "application/json",
    },
    doFetch: config.fetch ?? fetch,
    send: config.send ?? ((to, text) => sendImessage(to, text)),
    sendFile: config.sendFile ?? ((to, file) => sendImessageFile(to, file)),
    read: config.readRows ?? readMessageRowsFromSqlite,
    dbPath: config.dbPath ?? chatDbPath(),
    since: config.sinceRowId ?? 0,
    timer: undefined,
    running: false,
  };
  return {
    start() {
      if (state.timer !== undefined) return;
      void runBridge(state);
      const interval = config.pollIntervalMs ?? 3000;
      state.timer = setInterval(() => void runBridge(state), interval);
      state.timer.unref();
    },
    stop() {
      if (state.timer === undefined) return;
      clearInterval(state.timer);
      state.timer = undefined;
    },
    tick: () => tickBridge(state),
  };
}
