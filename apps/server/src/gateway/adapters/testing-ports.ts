import type {
  DiscordButton,
  DiscordInboundUpdate,
  DiscordInteractionUpdate,
  DiscordPort,
} from "./discord-port.ts";
import type { MatrixInboundUpdate, MatrixPort } from "./matrix-port.ts";
import type {
  SlackActionUpdate,
  SlackEventUpdate,
  SlackPort,
  SlackPostApproval,
  SlackPostMessage,
} from "./slack-port.ts";
import type {
  TelegramButton,
  TelegramCallbackUpdate,
  TelegramInboundUpdate,
  TelegramPort,
} from "./telegram-port.ts";
import type {
  BaileysConnectionUpdate,
  BaileysPort,
  BaileysRawMessage,
} from "./whatsapp-baileys-port.ts";

export function fakeTelegram() {
  let onMessage: ((update: TelegramInboundUpdate) => void) | undefined;
  let onCallback: ((update: TelegramCallbackUpdate) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    sent: [] as {
      chatId: string;
      text: string;
      threadId?: string | undefined;
    }[],
    actions: [] as {
      chatId: string;
      action: "typing";
      threadId?: string | undefined;
    }[],
    buttonsSent: [] as {
      chatId: string;
      text: string;
      buttons: TelegramButton[];
    }[],
    answered: [] as string[],
    polling: false,
    port: {
      onMessage(handler: (update: TelegramInboundUpdate) => void) {
        onMessage = handler;
      },
      onCallbackQuery(handler: (update: TelegramCallbackUpdate) => void) {
        onCallback = handler;
      },
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async startPolling() {
        fake.polling = true;
      },
      async stopPolling() {
        fake.polling = false;
      },
      async sendMessage(
        chatId: string,
        text: string,
        threadId?: string,
      ): Promise<void> {
        fake.sent.push({ chatId, text, threadId });
      },
      async sendButtons(
        chatId: string,
        text: string,
        buttons: TelegramButton[],
      ): Promise<void> {
        fake.buttonsSent.push({ chatId, text, buttons });
      },
      async sendChatAction(
        chatId: string,
        action: "typing",
        threadId?: string,
      ): Promise<void> {
        fake.actions.push({ chatId, action, threadId });
      },
      async answerCallbackQuery(id: string): Promise<void> {
        fake.answered.push(id);
      },
    } satisfies TelegramPort,
    emitMessage(update: TelegramInboundUpdate) {
      onMessage?.(update);
    },
    emitCallback(update: TelegramCallbackUpdate) {
      onCallback?.(update);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}

export function fakeDiscord(botUserId = "bot-1") {
  let onMessage: ((update: DiscordInboundUpdate) => void) | undefined;
  let onInteraction: ((update: DiscordInteractionUpdate) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    loggedIn: [] as string[],
    sent: [] as {
      channelId: string;
      text: string;
      buttons?: DiscordButton[] | undefined;
    }[],
    typing: [] as string[],
    destroyed: false,
    port: {
      onMessage(handler: (update: DiscordInboundUpdate) => void) {
        onMessage = handler;
      },
      onInteraction(handler: (update: DiscordInteractionUpdate) => void) {
        onInteraction = handler;
      },
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async login(token: string): Promise<void> {
        fake.loggedIn.push(token);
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
      async sendTyping(channelId: string): Promise<void> {
        fake.typing.push(channelId);
      },
    } satisfies DiscordPort,
    emitMessage(update: DiscordInboundUpdate) {
      onMessage?.(update);
    },
    emitInteraction(update: DiscordInteractionUpdate) {
      onInteraction?.(update);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}

export function fakeSlack(botUserId = "UBOT") {
  let onEvent: ((update: SlackEventUpdate) => void) | undefined;
  let onAction: ((update: SlackActionUpdate) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    started: false,
    stopped: false,
    sent: [] as SlackPostMessage[],
    approvals: [] as SlackPostApproval[],
    port: {
      onEvent(handler: (update: SlackEventUpdate) => void) {
        onEvent = handler;
      },
      onAction(handler: (update: SlackActionUpdate) => void) {
        onAction = handler;
      },
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async start(): Promise<string | undefined> {
        fake.started = true;
        return botUserId;
      },
      async stop(): Promise<void> {
        fake.stopped = true;
      },
      async postMessage(message: SlackPostMessage): Promise<void> {
        fake.sent.push(message);
      },
      async postApproval(prompt: SlackPostApproval): Promise<void> {
        fake.approvals.push(prompt);
      },
    } satisfies SlackPort,
    emitEvent(update: SlackEventUpdate) {
      onEvent?.(update);
    },
    emitAction(update: SlackActionUpdate) {
      onAction?.(update);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}

export function fakeMatrix(userId = "@felis:example.org") {
  let onMessage: ((update: MatrixInboundUpdate) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    started: false,
    stopped: false,
    sent: [] as {
      roomId: string;
      body: string;
      threadId?: string | undefined;
    }[],
    typing: [] as string[],
    port: {
      get userId() {
        return userId;
      },
      onMessage(handler: (update: MatrixInboundUpdate) => void) {
        onMessage = handler;
      },
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async start(): Promise<void> {
        fake.started = true;
      },
      stop() {
        fake.stopped = true;
      },
      async sendMessage(
        roomId: string,
        body: string,
        threadId?: string,
      ): Promise<void> {
        fake.sent.push({ roomId, body, threadId });
      },
      async sendTyping(roomId: string): Promise<void> {
        fake.typing.push(roomId);
      },
    } satisfies MatrixPort,
    emitMessage(update: MatrixInboundUpdate) {
      onMessage?.(update);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}

export function fakeBaileys(
  options: { registered?: boolean; pairingCode?: string } = {},
) {
  let onConnection: ((update: BaileysConnectionUpdate) => void) | undefined;
  let onMessages: ((messages: BaileysRawMessage[]) => void) | undefined;
  let onError: ((error: unknown) => void) | undefined;
  const fake = {
    pairingRequests: [] as string[],
    sent: [] as { jid: string; text: string }[],
    typing: [] as string[],
    stopped: false,
    port: {
      registered: options.registered ?? false,
      onConnectionUpdate(handler: (update: BaileysConnectionUpdate) => void) {
        onConnection = handler;
      },
      onMessagesUpsert(handler: (messages: BaileysRawMessage[]) => void) {
        onMessages = handler;
      },
      onError(handler: (error: unknown) => void) {
        onError = handler;
      },
      async requestPairingCode(phoneNumber: string): Promise<string> {
        fake.pairingRequests.push(phoneNumber);
        return options.pairingCode ?? "PAIR-1234";
      },
      async sendMessage(jid: string, text: string): Promise<void> {
        fake.sent.push({ jid, text });
      },
      async sendTyping(jid: string): Promise<void> {
        fake.typing.push(jid);
      },
      async stop(): Promise<void> {
        fake.stopped = true;
      },
    } satisfies BaileysPort,
    emitConnection(update: BaileysConnectionUpdate) {
      onConnection?.(update);
    },
    emitMessages(messages: BaileysRawMessage[]) {
      onMessages?.(messages);
    },
    emitError(error: unknown) {
      onError?.(error);
    },
  };
  return fake;
}
