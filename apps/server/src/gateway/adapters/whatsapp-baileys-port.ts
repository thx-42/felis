import {
  type AuthenticationState,
  DisconnectReason,
  downloadMediaMessage,
  makeWASocket,
  normalizeMessageContent,
  useMultiFileAuthState,
  type WABrowserDescription,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";

/** Rule 7: we introduce ourselves as felis, never as WhatsApp Web or a browser. */
export const BAILEYS_BROWSER: WABrowserDescription = [
  "felis",
  "Gateway",
  "1.0",
];

import type { GatewayFile } from "../types.ts";

export type BaileysConnectionUpdate = {
  connection?: "open" | "connecting" | "close" | undefined;
  qr?: string | undefined;
  loggedOut?: boolean | undefined;
};

type BaileysLength =
  | number
  | string
  | { toString(): string }
  | null
  | undefined;

type BaileysContextInfo = { mentionedJid?: string[] | null } | null;

type BaileysMediaMessage = {
  contextInfo?: BaileysContextInfo;
  caption?: string | null;
  mimetype?: string | null;
  fileName?: string | null;
  fileLength?: BaileysLength;
};

type BaileysWrapped = { message?: BaileysContent | null } | null;

export type BaileysContent = {
  conversation?: string | null;
  extendedTextMessage?: {
    text?: string | null;
    contextInfo?: BaileysContextInfo;
  } | null;
  imageMessage?: BaileysMediaMessage | null;
  documentMessage?: BaileysMediaMessage | null;
  audioMessage?: BaileysMediaMessage | null;
  videoMessage?: BaileysMediaMessage | null;
  documentWithCaptionMessage?: BaileysWrapped;
  ephemeralMessage?: BaileysWrapped;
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
  message?: BaileysContent | null | undefined;
  pushName?: string | null | undefined;
  messageTimestamp?:
    | number
    | string
    | { toString(): string }
    | null
    | undefined;
};

/**
 * WhatsApp wraps some messages in another one: a document sent with a caption,
 * a disappearing message, a view-once photo. This gives what is inside.
 */
export function contentOf(raw: BaileysRawMessage): BaileysContent | undefined {
  return normalizeMessageContent(raw.message as WAMessage["message"]) as
    | BaileysContent
    | undefined;
}

export type BaileysSocketLike = {
  getBotJid?: () => string | undefined;
  onConnectionUpdate(handler: (update: BaileysConnectionUpdate) => void): void;
  onCredsUpdate(handler: () => void): void;
  onMessagesUpsert(handler: (messages: BaileysRawMessage[]) => void): void;
  requestPairingCode(phoneNumber: string): Promise<string>;
  sendMessage(jid: string, text: string): Promise<void>;
  sendFile(jid: string, file: GatewayFile): Promise<void>;
  sendPresenceUpdate(type: "composing", jid?: string): Promise<void>;
  end(): Promise<void>;
};

export type BaileysPort = {
  readonly registered: boolean;
  getBotJid?: () => string | undefined;
  onConnectionUpdate(handler: (update: BaileysConnectionUpdate) => void): void;
  onMessagesUpsert(handler: (messages: BaileysRawMessage[]) => void): void;
  onError(handler: (error: unknown) => void): void;
  requestPairingCode(phoneNumber: string): Promise<string>;
  sendMessage(jid: string, text: string): Promise<void>;
  sendFile(jid: string, file: GatewayFile): Promise<void>;
  sendTyping(jid: string): Promise<void>;
  downloadMedia(raw: BaileysRawMessage): Promise<Uint8Array>;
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

function statusCodeOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const output = (error as { output?: { statusCode?: unknown } }).output;
  return typeof output?.statusCode === "number" ? output.statusCode : undefined;
}

export function wrapSocket(socket: WASocket): BaileysSocketLike {
  return {
    getBotJid: () => socket.user?.id,
    onConnectionUpdate(handler) {
      socket.ev.on("connection.update", (update) => {
        const code = statusCodeOf(update.lastDisconnect?.error);
        handler({
          connection: update.connection,
          qr: update.qr,
          loggedOut: code === DisconnectReason.loggedOut,
        });
      });
    },
    onCredsUpdate(handler) {
      socket.ev.on("creds.update", () => {
        handler();
      });
    },
    onMessagesUpsert(handler) {
      socket.ev.on("messages.upsert", ({ messages, type }) => {
        if (type !== "notify") return;
        handler(messages);
      });
    },
    requestPairingCode: (phoneNumber) => socket.requestPairingCode(phoneNumber),
    async sendMessage(jid, text) {
      await socket.sendMessage(jid, { text });
    },
    async sendFile(jid, file) {
      if (file.mimeType === "image/png" || file.mimeType === "image/jpeg") {
        await socket.sendMessage(jid, {
          image: file.bytes,
          mimetype: file.mimeType,
        });
        return;
      }
      await socket.sendMessage(jid, {
        document: file.bytes,
        mimetype: file.mimeType,
        fileName: file.name,
      });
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
    getBotJid: () => socket.getBotJid?.(),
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
    sendFile: (jid, file) => socket.sendFile(jid, file),
    sendTyping: (jid) => socket.sendPresenceUpdate("composing", jid),
    async downloadMedia(raw) {
      const buffer = await downloadMediaMessage(
        raw as unknown as WAMessage,
        "buffer",
        {},
      );
      return new Uint8Array(buffer);
    },
    stop: () => socket.end(),
  };
}
