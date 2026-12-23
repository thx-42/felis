import { Bot, InlineKeyboard, InputFile } from "grammy";
import type { GatewayFile } from "../types.ts";
import { downloadTelegramFile, telegramFilesOf } from "./telegram-files.ts";
import type { TelegramText } from "./telegram-markdown.ts";

export type TelegramInboundFile = {
  fileId: string;
  name: string;
  mimeType?: string | undefined;
  size?: number | undefined;
};

export type TelegramInboundUpdate = {
  messageId: string;
  chatId: string;
  chatType: string;
  chatTitle?: string | undefined;
  threadId?: string | undefined;
  fromId: string;
  fromIsBot: boolean;
  fromLabel?: string | undefined;
  text?: string | undefined;
  caption?: string | undefined;
  files?: TelegramInboundFile[] | undefined;
};

export type TelegramCallbackUpdate = {
  id: string;
  data: string;
  chatId: string;
  threadId?: string | undefined;
  fromId: string;
  fromLabel?: string | undefined;
  isGroup: boolean;
};

export type TelegramButton = { text: string; data: string };

export type TelegramCommand = { command: string; description: string };

export type TelegramLanguageCode = "fr" | "en" | "es" | "de" | "ja" | "zh";

export type TelegramFileKind = "photo" | "document";

export type TelegramPort = {
  init?: () => Promise<string | undefined>;
  setMyCommands(
    commands: readonly TelegramCommand[],
    languageCode?: TelegramLanguageCode,
  ): Promise<void>;
  onMessage(handler: (update: TelegramInboundUpdate) => void): void;
  onCallbackQuery(handler: (update: TelegramCallbackUpdate) => void): void;
  onError(handler: (error: unknown) => void): void;
  startPolling(
    onUsername: (username: string | undefined) => void,
  ): Promise<void>;
  stopPolling(): Promise<void>;
  sendMessage(
    chatId: string,
    body: TelegramText,
    threadId?: string,
  ): Promise<string | undefined>;
  sendMessageDraft?(
    chatId: string,
    draftId: number,
    body: TelegramText,
    threadId?: string,
  ): Promise<void>;
  editMessageText?(
    chatId: string,
    messageId: string,
    body: TelegramText,
  ): Promise<void>;
  sendButtons(
    chatId: string,
    text: string,
    buttons: TelegramButton[],
    threadId?: string,
  ): Promise<void>;
  sendChatAction(
    chatId: string,
    action: "typing",
    threadId?: string,
  ): Promise<void>;
  sendFile(
    chatId: string,
    file: GatewayFile,
    kind: TelegramFileKind,
    threadId?: string,
  ): Promise<void>;
  downloadFile(fileId: string): Promise<Uint8Array>;
  answerCallbackQuery(id: string): Promise<void>;
};

type TelegramHandlers = {
  message?: ((update: TelegramInboundUpdate) => void) | undefined;
  callback?: ((update: TelegramCallbackUpdate) => void) | undefined;
  error?: ((error: unknown) => void) | undefined;
};

function threadOptions(
  threadId: string | undefined,
): { message_thread_id: number } | undefined {
  if (!threadId || !/^\d+$/.test(threadId)) return undefined;
  const value = Number(threadId);
  return Number.isSafeInteger(value) && value > 0
    ? { message_thread_id: value }
    : undefined;
}

function registerHandlers(bot: Bot, handlers: TelegramHandlers): void {
  bot.on("message", (context) => {
    const message = context.message;
    const sender = message?.from;
    if (!message || !sender) return;
    handlers.message?.({
      messageId: String(message.message_id),
      chatId: String(message.chat.id),
      chatType: message.chat.type,
      chatTitle: "title" in message.chat ? message.chat.title : undefined,
      threadId:
        message.message_thread_id === undefined
          ? undefined
          : String(message.message_thread_id),
      fromId: String(sender.id),
      fromIsBot: sender.is_bot === true,
      fromLabel: sender.username ?? sender.first_name,
      text: message.text,
      caption: message.caption,
      files: telegramFilesOf(message),
    });
  });
  bot.on("callback_query", (context) => {
    const query = context.callbackQuery;
    const message = query?.message;
    if (!query?.data || !message) return;
    const chat = message.chat;
    handlers.callback?.({
      id: query.id,
      data: query.data,
      chatId: String(chat.id),
      threadId:
        "message_thread_id" in message &&
        message.message_thread_id !== undefined
          ? String(message.message_thread_id)
          : undefined,
      fromId: String(query.from.id),
      fromLabel: query.from.username ?? query.from.first_name,
      isGroup: chat.type === "group" || chat.type === "supergroup",
    });
  });
  bot.catch((error) => {
    handlers.error?.(error);
  });
}

async function poll(
  bot: Bot,
  handlers: TelegramHandlers,
  onUsername: (username: string | undefined) => void,
): Promise<void> {
  try {
    await bot.start({ onStart: (info) => onUsername(info.username) });
  } catch (error) {
    // grammY still believes it polls after a conflict: without a stop, the
    // next start would do nothing.
    await bot.stop().catch((stopError: unknown) => handlers.error?.(stopError));
    throw error;
  }
}

export function createDefaultTelegramPort(token: string): TelegramPort {
  const bot = new Bot(token);
  const handlers: TelegramHandlers = {};
  registerHandlers(bot, handlers);
  return {
    async init() {
      await bot.init();
      return bot.botInfo.username;
    },
    async setMyCommands(commands, languageCode) {
      if (languageCode === undefined) {
        await bot.api.setMyCommands(commands);
        return;
      }
      await bot.api.setMyCommands(commands, { language_code: languageCode });
    },
    onMessage(handler) {
      handlers.message = handler;
    },
    onCallbackQuery(handler) {
      handlers.callback = handler;
    },
    onError(handler) {
      handlers.error = handler;
    },
    startPolling: (onUsername) => poll(bot, handlers, onUsername),
    stopPolling: () => bot.stop(),
    async sendMessage(chatId, { text, entities }, threadId) {
      const sent = await bot.api.sendMessage(chatId, text, {
        ...threadOptions(threadId),
        entities,
      });
      return String(sent.message_id);
    },
    async sendMessageDraft(chatId, draftId, { text, entities }, threadId) {
      await bot.api.sendMessageDraft(Number(chatId), draftId, text, {
        ...threadOptions(threadId),
        entities,
      });
    },
    async editMessageText(chatId, messageId, { text, entities }) {
      await bot.api.editMessageText(chatId, Number(messageId), text, {
        entities,
      });
    },
    async sendButtons(chatId, text, buttons, threadId) {
      const keyboard = new InlineKeyboard();
      for (const button of buttons) {
        keyboard.text(button.text, button.data);
      }
      await bot.api.sendMessage(chatId, text, {
        ...threadOptions(threadId),
        reply_markup: keyboard,
      });
    },
    async sendChatAction(chatId, action, threadId) {
      await bot.api.sendChatAction(chatId, action, threadOptions(threadId));
    },
    async sendFile(chatId, file, kind, threadId) {
      const upload = new InputFile(file.bytes, file.name);
      const options = threadOptions(threadId) ?? {};
      if (kind === "photo") {
        await bot.api.sendPhoto(chatId, upload, options);
        return;
      }
      await bot.api.sendDocument(chatId, upload, options);
    },
    async downloadFile(fileId) {
      return downloadTelegramFile(bot, fileId);
    },
    async answerCallbackQuery(id) {
      await bot.api.answerCallbackQuery(id);
    },
  };
}
