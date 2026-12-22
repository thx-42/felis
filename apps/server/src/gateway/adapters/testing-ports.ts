import type { GatewayFile } from "../types.ts";
import type { MatrixEncryptedFile, MatrixFileKind } from "./matrix-file.ts";
import type { MatrixInboundUpdate, MatrixPort } from "./matrix-port.ts";
import type {
  BaileysConnectionUpdate,
  BaileysPort,
  BaileysRawMessage,
} from "./whatsapp-baileys-port.ts";

export { fakeDiscord, fakeTelegram } from "./testing-ports-chat.ts";
export { fakeSlack } from "./testing-ports-slack.ts";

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
    files: [] as {
      roomId: string;
      file: GatewayFile;
      kind: MatrixFileKind;
      threadId?: string | undefined;
    }[],
    typing: [] as string[],
    downloads: [] as {
      url: string;
      encryptedFile?: MatrixEncryptedFile | undefined;
    }[],
    downloadBytes: {} as Record<string, Uint8Array>,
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
      async sendFile(
        roomId: string,
        file: GatewayFile,
        kind: MatrixFileKind,
        threadId?: string,
      ): Promise<void> {
        fake.files.push({ roomId, file, kind, threadId });
      },
      async sendTyping(roomId: string): Promise<void> {
        fake.typing.push(roomId);
      },
      async downloadFile(
        url: string,
        encryptedFile?: MatrixEncryptedFile,
      ): Promise<Uint8Array> {
        fake.downloads.push({ url, encryptedFile });
        const bytes = fake.downloadBytes[url];
        if (!bytes) throw new Error(`no fake bytes for ${url}`);
        return bytes;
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
    sentFiles: [] as { jid: string; file: GatewayFile }[],
    typing: [] as string[],
    mediaDownloads: [] as BaileysRawMessage[],
    mediaBytes: {} as Record<string, Uint8Array>,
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
      async sendFile(jid: string, file: GatewayFile): Promise<void> {
        fake.sentFiles.push({ jid, file });
      },
      async sendTyping(jid: string): Promise<void> {
        fake.typing.push(jid);
      },
      async downloadMedia(raw: BaileysRawMessage): Promise<Uint8Array> {
        fake.mediaDownloads.push(raw);
        const id = raw.key?.id ?? "";
        const bytes = fake.mediaBytes[id];
        if (!bytes) throw new Error(`no fake media bytes for ${id}`);
        return bytes;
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
