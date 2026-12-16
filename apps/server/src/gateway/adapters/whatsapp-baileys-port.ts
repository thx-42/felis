import {
  type AuthenticationState,
  makeWASocket,
  useMultiFileAuthState,
  type WABrowserDescription,
  type WASocket,
} from "@whiskeysockets/baileys";

/** Rule 7: we introduce ourselves as felis, never as WhatsApp Web or a browser. */
export const BAILEYS_BROWSER: WABrowserDescription = [
  "felis",
  "Gateway",
  "1.0",
];

export type BaileysConnectionUpdate = {
  connection?: "open" | "connecting" | "close" | undefined;
  qr?: string | undefined;
};

export type BaileysRawMessage = {
  key?:
    | {
        id?: string | null;
        remoteJid?: string | null;
        fromMe?: boolean | null;
        participant?: string | null;
      }
    | null
    | undefined;
  message?:
    | {
        conversation?: string | null;
        extendedTextMessage?: { text?: string | null } | null;
      }
    | null
    | undefined;
  pushName?: string | null | undefined;
  messageTimestamp?:
    | number
    | string
    | { toString(): string }
    | null
    | undefined;
};

export type BaileysSocketLike = {
  onConnectionUpdate(handler: (update: BaileysConnectionUpdate) => void): void;
  onCredsUpdate(handler: () => void): void;
  onMessagesUpsert(handler: (messages: BaileysRawMessage[]) => void): void;
  requestPairingCode(phoneNumber: string): Promise<string>;
  sendMessage(jid: string, text: string): Promise<void>;
  sendPresenceUpdate(type: "composing", jid?: string): Promise<void>;
  end(): Promise<void>;
};

export type BaileysPort = {
  readonly registered: boolean;
  onConnectionUpdate(handler: (update: BaileysConnectionUpdate) => void): void;
  onMessagesUpsert(handler: (messages: BaileysRawMessage[]) => void): void;
  onError(handler: (error: unknown) => void): void;
  requestPairingCode(phoneNumber: string): Promise<string>;
  sendMessage(jid: string, text: string): Promise<void>;
  sendTyping(jid: string): Promise<void>;
  stop(): Promise<void>;
};

export type BaileysSocketConfig = {
  auth: AuthenticationState;
  browser: WABrowserDescription;
};

export type BaileysPortOptions = {
  authDir: string;
  makeSocket?: (config: BaileysSocketConfig) => BaileysSocketLike;
};

type BaileysHandlers = {
  connection?: ((update: BaileysConnectionUpdate) => void) | undefined;
  messages?: ((messages: BaileysRawMessage[]) => void) | undefined;
  error?: ((error: unknown) => void) | undefined;
};

function wrapSocket(socket: WASocket): BaileysSocketLike {
  return {
    onConnectionUpdate(handler) {
      socket.ev.on("connection.update", (update) => {
        handler(update);
      });
    },
    onCredsUpdate(handler) {
      socket.ev.on("creds.update", () => {
        handler();
      });
    },
    onMessagesUpsert(handler) {
      socket.ev.on("messages.upsert", ({ messages }) => {
        handler(messages);
      });
    },
    requestPairingCode: (phoneNumber) => socket.requestPairingCode(phoneNumber),
    async sendMessage(jid, text) {
      await socket.sendMessage(jid, { text });
    },
    async sendPresenceUpdate(type, jid) {
      await socket.sendPresenceUpdate(type, jid);
    },
    async end() {
      await socket.end(undefined);
    },
  };
}

function defaultMakeSocket(config: BaileysSocketConfig): BaileysSocketLike {
  return wrapSocket(makeWASocket(config));
}

export async function createBaileysPort(
  options: BaileysPortOptions,
): Promise<BaileysPort> {
  const { state, saveCreds } = await useMultiFileAuthState(options.authDir);
  const makeSocket = options.makeSocket ?? defaultMakeSocket;
  const socket = makeSocket({ auth: state, browser: BAILEYS_BROWSER });
  const handlers: BaileysHandlers = {};
  socket.onConnectionUpdate((update) => {
    handlers.connection?.(update);
  });
  socket.onMessagesUpsert((messages) => {
    handlers.messages?.(messages);
  });
  socket.onCredsUpdate(() => {
    void saveCreds().catch((error: unknown) => {
      handlers.error?.(error);
    });
  });
  return {
    registered: state.creds.registered,
    onConnectionUpdate(handler) {
      handlers.connection = handler;
    },
    onMessagesUpsert(handler) {
      handlers.messages = handler;
    },
    onError(handler) {
      handlers.error = handler;
    },
    requestPairingCode: (phoneNumber) => socket.requestPairingCode(phoneNumber),
    sendMessage: (jid, text) => socket.sendMessage(jid, text),
    sendTyping: (jid) => socket.sendPresenceUpdate("composing", jid),
    stop: () => socket.end(),
  };
}
