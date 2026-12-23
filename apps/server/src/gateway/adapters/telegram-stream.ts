import type { GatewayStreamMessage } from "../types.ts";
import { threadIdOf } from "./shared.ts";
import { telegramChunks } from "./telegram-markdown.ts";
import type { TelegramPort } from "./telegram-port.ts";

const maxDraftLength = 4096;
const minUpdateMs = 1000;

type DraftEntry = {
  mode: "draft";
  draftId: number;
  lastText: string;
  lastAt: number;
};
type EditEntry = {
  mode: "edit";
  chunks: { id: string; signature: string }[];
  lastText: string;
  lastAt: number;
};
type StreamEntry = DraftEntry | EditEntry;

export type TelegramStreams = {
  update(port: TelegramPort, message: GatewayStreamMessage): Promise<void>;
  finish(port: TelegramPort, message: GatewayStreamMessage): Promise<void>;
  reset(): void;
};

function isPrivateChat(chatId: string): boolean {
  if (!/^\d+$/.test(chatId)) return false;
  const value = Number(chatId);
  return Number.isSafeInteger(value) && value > 0;
}

function canDraft(port: TelegramPort, chatId: string): boolean {
  return isPrivateChat(chatId) && typeof port.sendMessageDraft === "function";
}

function throttle(entry: StreamEntry, text: string): boolean {
  if (entry.lastText === text) return false;
  const now = Date.now();
  if (now - entry.lastAt < minUpdateMs) return false;
  entry.lastText = text;
  entry.lastAt = now;
  return true;
}

async function updateDraft(
  port: TelegramPort,
  message: GatewayStreamMessage,
  entry: DraftEntry,
  text: string,
): Promise<void> {
  if (!throttle(entry, text)) return;
  const draftText = telegramChunks(text, maxDraftLength).at(-1);
  if (!draftText) return;
  await port.sendMessageDraft?.(
    message.externalChatId,
    entry.draftId,
    draftText,
    threadIdOf(message.externalThreadId),
  );
}

async function applyEdit(
  port: TelegramPort,
  message: GatewayStreamMessage,
  entry: EditEntry,
  text: string,
): Promise<void> {
  const chunks = telegramChunks(text);
  const threadId = threadIdOf(message.externalThreadId);
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    if (!chunk) continue;
    const signature = JSON.stringify(chunk);
    const existing = entry.chunks[index];
    if (existing) {
      if (existing.signature !== signature && port.editMessageText) {
        await port.editMessageText(message.externalChatId, existing.id, chunk);
        existing.signature = signature;
      }
      continue;
    }
    const id =
      (await port.sendMessage(message.externalChatId, chunk, threadId)) ??
      `${index}`;
    entry.chunks.push({ id, signature });
  }
}

async function updateEdit(
  port: TelegramPort,
  message: GatewayStreamMessage,
  entry: EditEntry,
  text: string,
): Promise<void> {
  if (!port.editMessageText || !throttle(entry, text)) return;
  await applyEdit(port, message, entry, text);
}

async function finishDraft(
  port: TelegramPort,
  message: GatewayStreamMessage,
  text: string,
): Promise<void> {
  const threadId = threadIdOf(message.externalThreadId);
  for (const chunk of telegramChunks(text)) {
    await port.sendMessage(message.externalChatId, chunk, threadId);
  }
}

let nextDraftId = 1;

function createEntry(
  port: TelegramPort,
  message: GatewayStreamMessage,
): StreamEntry {
  if (canDraft(port, message.externalChatId)) {
    return {
      mode: "draft",
      draftId: nextDraftId++,
      lastText: "",
      lastAt: Number.NEGATIVE_INFINITY,
    };
  }
  return {
    mode: "edit",
    chunks: [],
    lastText: "",
    lastAt: Number.NEGATIVE_INFINITY,
  };
}

function enqueue<T>(
  tails: Map<string, Promise<void>>,
  streamId: string,
  task: () => Promise<T>,
): Promise<T> {
  const previous = tails.get(streamId) ?? Promise.resolve();
  const result = previous.then(task, task);
  // The caller receives `result`, including its rejection. The tail only
  // settles so the next update or the final text still runs after a failure.
  const settled = result.then(
    () => undefined,
    () => undefined,
  );
  tails.set(streamId, settled);
  void settled.then(() => {
    if (tails.get(streamId) === settled) tails.delete(streamId);
  });
  return result;
}

export function createTelegramStreams(): TelegramStreams {
  const entries = new Map<string, StreamEntry>();
  const tails = new Map<string, Promise<void>>();
  return {
    update(port, message) {
      return enqueue(tails, message.streamId, async () => {
        const text = message.bodyText.trim();
        if (!text) return;
        let entry = entries.get(message.streamId);
        if (!entry) {
          entry = createEntry(port, message);
          entries.set(message.streamId, entry);
        }
        if (entry.mode === "draft") {
          await updateDraft(port, message, entry, text);
        } else {
          await updateEdit(port, message, entry, text);
        }
      });
    },
    finish(port, message) {
      return enqueue(tails, message.streamId, async () => {
        const entry = entries.get(message.streamId);
        entries.delete(message.streamId);
        const text = message.bodyText.trim();
        if (!text) return;
        if (entry?.mode === "draft") {
          await finishDraft(port, message, text);
          return;
        }
        const editEntry: EditEntry = entry ?? {
          mode: "edit",
          chunks: [],
          lastText: "",
          lastAt: Number.NEGATIVE_INFINITY,
        };
        await applyEdit(port, message, editEntry, text);
      });
    },
    reset() {
      entries.clear();
    },
  };
}
