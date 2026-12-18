import type { GatewayStreamMessage } from "../types.ts";
import { chunkText, threadIdOf } from "./shared.ts";
import type { TelegramPort } from "./telegram-port.ts";

const maxMessageLength = 4000;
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
  chunks: { id: string; text: string }[];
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
  const draftText = chunkText(text, maxDraftLength).at(-1) ?? "";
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
  const chunks = chunkText(text, maxMessageLength);
  const threadId = threadIdOf(message.externalThreadId);
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index] ?? "";
    const existing = entry.chunks[index];
    if (existing) {
      if (existing.text !== chunk && port.editMessageText) {
        await port.editMessageText(message.externalChatId, existing.id, chunk);
        existing.text = chunk;
      }
      continue;
    }
    const id =
      (await port.sendMessage(message.externalChatId, chunk, threadId)) ??
      `${index}`;
    entry.chunks.push({ id, text: chunk });
  }
}

async function updateEdit(
  port: TelegramPort,
  message: GatewayStreamMessage,
  entry: EditEntry,
  text: string,
): Promise<void> {
  if (!throttle(entry, text)) return;
  await applyEdit(port, message, entry, text);
}

async function finishDraft(
  port: TelegramPort,
  message: GatewayStreamMessage,
  text: string,
): Promise<void> {
  const threadId = threadIdOf(message.externalThreadId);
  for (const chunk of chunkText(text, maxMessageLength)) {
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

export function createTelegramStreams(): TelegramStreams {
  const entries = new Map<string, StreamEntry>();
  return {
    async update(port, message) {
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
    },
    async finish(port, message) {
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
    },
    reset() {
      entries.clear();
    },
  };
}
