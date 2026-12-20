import type { GatewayFile } from "../types.ts";
import type {
  DiscordButton,
  DiscordCommand,
  DiscordCommandUpdate,
  DiscordInboundUpdate,
  DiscordInteractionUpdate,
  DiscordPort,
} from "./discord-port.ts";
import type { TelegramText } from "./telegram-markdown.ts";
import type {
  TelegramButton,
  TelegramCallbackUpdate,
  TelegramCommand,
  TelegramInboundUpdate,
  TelegramPort,
} from "./telegram-port.ts";

type TelegramFakeState = {
  sent: {
    chatId: string;
    text: string;
    threadId?: string | undefined;
  }[];
  drafts: {
    chatId: string;
    draftId: number;
    text: string;
    threadId?: string | undefined;
  }[];
  edits: { chatId: string; messageId: string; text: string }[];
  files: {
    chatId: string;
    file: GatewayFile;
    kind: "photo" | "document";
    threadId?: string | undefined;
  }[];
  nextMessageId: number;
  actions: {
    chatId: string;
    action: "typing";
    threadId?: string | undefined;
  }[];
  buttonsSent: {
    chatId: string;
    text: string;
    buttons: TelegramButton[];
  }[];
  answered: string[];
  registered: {
    commands: TelegramCommand[];
    languageCode?: string | undefined;
  }[];
  downloads: string[];
  downloadBytes: Record<string, Uint8Array>;
  polling: boolean;
};

type TelegramHandlers = {
  message?: ((update: TelegramInboundUpdate) => void) | undefined;
  callback?: ((update: TelegramCallbackUpdate) => void) | undefined;
  error?: ((error: unknown) => void) | undefined;
};

function telegramPort(
  state: TelegramFakeState,
  handlers: TelegramHandlers,
  options: { failSetMyCommands: boolean; supportsDrafts: boolean },
): TelegramPort {
  return {
    onMessage(handler) {
      handlers.message = handler;
    },
    onCallbackQuery(handler) {
      handlers.callback = handler;
    },
    onError(handler) {
      handlers.error = handler;
    },
    async setMyCommands(commands, languageCode) {
      if (options.failSetMyCommands) throw new Error("setMyCommands failed");
      state.registered.push({ commands: [...commands], languageCode });
    },
    async startPolling() {
      state.polling = true;
    },
    async stopPolling() {
      state.polling = false;
    },
    async sendMessage(chatId, { text }, threadId) {
      state.sent.push({ chatId, text, threadId });
      state.nextMessageId += 1;
      return String(state.nextMessageId);
    },
    ...(options.supportsDrafts
      ? {
          async sendMessageDraft(
            chatId: string,
            draftId: number,
            { text }: TelegramText,
            threadId?: string,
          ) {
            state.drafts.push({ chatId, draftId, text, threadId });
          },
        }
      : {}),
    async editMessageText(chatId, messageId, { text }) {
      state.edits.push({ chatId, messageId, text });
    },
    async sendButtons(chatId, text, buttons) {
      state.buttonsSent.push({ chatId, text, buttons });
    },
    async sendChatAction(chatId, action, threadId) {
      state.actions.push({ chatId, action, threadId });
    },
    async sendFile(chatId, file, kind, threadId) {
      state.files.push({ chatId, file, kind, threadId });
    },
    async downloadFile(fileId) {
      state.downloads.push(fileId);
      const bytes = state.downloadBytes[fileId];
      if (!bytes) throw new Error(`no fake bytes for ${fileId}`);
      return bytes;
    },
    async answerCallbackQuery(id) {
      state.answered.push(id);
    },
  };
}

export function fakeTelegram(
  options: { failSetMyCommands?: boolean; supportsDrafts?: boolean } = {},
) {
  const handlers: TelegramHandlers = {};
  const state: TelegramFakeState = {
    sent: [],
    drafts: [],
    edits: [],
    files: [],
    nextMessageId: 0,
    actions: [],
    buttonsSent: [],
    answered: [],
    registered: [],
    downloads: [],
    downloadBytes: {},
    polling: false,
  };
  return {
    sent: state.sent,
    drafts: state.drafts,
    edits: state.edits,
    files: state.files,
    actions: state.actions,
    buttonsSent: state.buttonsSent,
    answered: state.answered,
    registered: state.registered,
    downloads: state.downloads,
    downloadBytes: state.downloadBytes,
    get polling() {
      return state.polling;
    },
    port: telegramPort(state, handlers, {
      failSetMyCommands: options.failSetMyCommands === true,
      supportsDrafts: options.supportsDrafts !== false,
    }),
    emitMessage(update: TelegramInboundUpdate) {
      handlers.message?.(update);
    },
    emitCallback(update: TelegramCallbackUpdate) {
      handlers.callback?.(update);
    },
    emitError(error: unknown) {
      handlers.error?.(error);
    },
  };
}

export function fakeDiscord(botUserId = "bot-1") {
  let onMessage: ((update: DiscordInboundUpdate) => void) | undefined;
  let onInteraction: ((update: DiscordInteractionUpdate) => void) | undefined;
  let onCommand: ((update: DiscordCommandUpdate) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    loggedIn: [] as string[],
    commands: [] as DiscordCommand[][],
    sent: [] as {
      channelId: string;
      text: string;
      buttons?: DiscordButton[] | undefined;
    }[],
    files: [] as { channelId: string; file: GatewayFile }[],
    typing: [] as string[],
    downloads: [] as string[],
    downloadBytes: {} as Record<string, Uint8Array>,
    destroyed: false,
    port: {
      onMessage(handler: (update: DiscordInboundUpdate) => void) {
        onMessage = handler;
      },
      onInteraction(handler: (update: DiscordInteractionUpdate) => void) {
        onInteraction = handler;
      },
      onCommand(handler: (update: DiscordCommandUpdate) => void) {
        onCommand = handler;
      },
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async login(token: string): Promise<void> {
        fake.loggedIn.push(token);
      },
      async setCommands(commands: readonly DiscordCommand[]): Promise<void> {
        fake.commands.push([...commands]);
      },
      async destroy(): Promise<void> {
        fake.destroyed = true;
      },
      getBotUserId: () => botUserId,
      async sendMessage(
        channelId: string,
        text: string,
        buttons?: DiscordButton[],
      ): Promise<void> {
        fake.sent.push({ channelId, text, buttons });
      },
      async sendFile(channelId: string, file: GatewayFile): Promise<void> {
        fake.files.push({ channelId, file });
      },
      async sendTyping(channelId: string): Promise<void> {
        fake.typing.push(channelId);
      },
      async downloadFile(url: string): Promise<Uint8Array> {
        fake.downloads.push(url);
        const bytes = fake.downloadBytes[url];
        if (!bytes) throw new Error(`no fake bytes for ${url}`);
        return bytes;
      },
    } satisfies DiscordPort,
    emitMessage(update: DiscordInboundUpdate) {
      onMessage?.(update);
    },
    emitInteraction(update: DiscordInteractionUpdate) {
      onInteraction?.(update);
    },
    emitCommand(update: DiscordCommandUpdate) {
      onCommand?.(update);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}
