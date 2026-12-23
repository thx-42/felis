import {
  type AnyPlatformDef,
  attachment,
  type Content,
  type Message,
  type PlatformProviderConfig,
  type Space,
  Spectrum,
} from "@spectrum-ts/core";
import { imessage as sdkImessage } from "@spectrum-ts/imessage";
import { z } from "zod";
import { AppError } from "../../errors.ts";
import type { GatewayFile } from "../types.ts";

const STARTUP_TIMEOUT_MS = 15_000;

export type ImessagePhotonInboundFile = {
  name: string;
  mimeType?: string | undefined;
  size?: number | undefined;
  read: () => Promise<Uint8Array>;
};

export type ImessagePhotonInbound = {
  messageId: string;
  chatId: string;
  isGroup: boolean;
  senderId: string;
  bodyText: string;
  sentAt?: number | undefined;
  files?: ImessagePhotonInboundFile[] | undefined;
};

export type ImessagePhotonPortInput = {
  projectId: string;
  projectSecret: string;
};

export type ImessagePhotonPort = {
  onError(handler: (error: unknown) => void): void;
  start(onMessage: (update: ImessagePhotonInbound) => void): Promise<void>;
  stop(): Promise<void>;
  sendMessage(chatId: string, text: string): Promise<void>;
  sendFile(chatId: string, file: GatewayFile): Promise<void>;
};

/**
 * `@spectrum-ts/imessage` 12.18.0 exposes a conditional public type that
 * TypeScript 7 resolves to an incomplete platform definition. Keep the runtime
 * SDK and model only the small surface felis uses.
 */
type ImessageSdk = {
  config(): unknown;
  (spectrum: unknown): { space: { get(id: string): Promise<Space> } };
};

const imessage = sdkImessage as unknown as ImessageSdk;

const imessageSpaceSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["dm", "group"]).optional(),
});

function providerConfig(): PlatformProviderConfig<AnyPlatformDef> {
  return imessage.config() as PlatformProviderConfig<AnyPlatformDef>;
}

type PhotonParts = {
  texts: string[];
  files: ImessagePhotonInboundFile[];
};

function photonFile(
  name: string | undefined,
  mimeType: string,
  size: number | undefined,
  read: () => Promise<Buffer>,
  fallbackName: string,
): ImessagePhotonInboundFile {
  return {
    name: name ?? fallbackName,
    mimeType,
    size,
    read: async () => new Uint8Array(await read()),
  };
}

function collectPhotonParts(
  content: Content,
  messageId: string,
  parts: PhotonParts,
): void {
  if (content.type === "text") {
    if (content.text.trim().length > 0) parts.texts.push(content.text);
    return;
  }
  if (content.type === "attachment") {
    parts.files.push(
      photonFile(
        content.name,
        content.mimeType,
        content.size,
        content.read,
        `attachment-${messageId}`,
      ),
    );
    return;
  }
  if (content.type === "voice") {
    parts.files.push(
      photonFile(
        content.name,
        content.mimeType,
        content.size,
        content.read,
        `voice-${messageId}`,
      ),
    );
    return;
  }
  if (content.type === "group") {
    for (const item of content.items) {
      collectPhotonParts(item.content, messageId, parts);
    }
  }
}

function inboundOf(
  space: Space,
  message: Message,
): ImessagePhotonInbound | undefined {
  if (message.direction !== "inbound") return undefined;
  const senderId = message.sender?.id ?? "";
  if (senderId.length === 0) return undefined;
  const parts: PhotonParts = { texts: [], files: [] };
  collectPhotonParts(message.content, message.id, parts);
  const bodyText = parts.texts.join("\n");
  if (bodyText.trim().length === 0 && parts.files.length === 0)
    return undefined;
  const info = imessageSpaceSchema.safeParse(space);
  const isGroup = info.success && info.data.type === "group";
  const sentAt = message.timestamp.getTime();
  return {
    messageId: message.id,
    chatId: space.id,
    isGroup,
    senderId,
    bodyText,
    ...(Number.isFinite(sentAt) ? { sentAt } : {}),
    ...(parts.files.length === 0 ? {} : { files: parts.files }),
  };
}

async function consumeMessages(
  messages: AsyncIterable<[Space, Message]>,
  rememberSpace: (space: Space) => void,
  onMessage: (update: ImessagePhotonInbound) => void,
): Promise<void> {
  for await (const [space, message] of messages) {
    rememberSpace(space);
    const update = inboundOf(space, message);
    if (update) onMessage(update);
  }
  throw new AppError("GATEWAY_STREAM_CLOSED", "common:errors.internal", {
    cause: new Error("Photon message stream ended"),
  });
}

type Running = {
  send(chatId: string, text: string): Promise<void>;
  sendFile(chatId: string, file: GatewayFile): Promise<void>;
  stop(): Promise<void>;
};

export function createDefaultImessagePhotonPort(
  input: ImessagePhotonPortInput,
): ImessagePhotonPort {
  let running: Running | undefined;
  let reportError: ((error: unknown) => void) | undefined;

  return {
    onError(handler) {
      reportError = handler;
    },
    async start(onMessage) {
      const app = await Spectrum({
        projectId: input.projectId,
        projectSecret: input.projectSecret,
        providers: [providerConfig()],
        signal: AbortSignal.timeout(STARTUP_TIMEOUT_MS),
      });
      const platform = imessage(app);
      const spaces = new Map<string, Space>();
      const spaceFor = async (chatId: string) => {
        const space = spaces.get(chatId) ?? (await platform.space.get(chatId));
        spaces.set(chatId, space);
        return space;
      };
      const send = async (chatId: string, text: string) => {
        await app.send(await spaceFor(chatId), text);
      };
      const sendFile = async (chatId: string, file: GatewayFile) => {
        const content = attachment(file.bytes, {
          name: file.name,
          mimeType: file.mimeType,
        });
        await app.send(await spaceFor(chatId), content);
      };
      running = { send, sendFile, stop: () => app.stop() };
      const session = running;
      void consumeMessages(
        app.messages,
        (space) => spaces.set(space.id, space),
        onMessage,
      ).catch((error: unknown) => {
        if (running !== session) return;
        if (reportError) reportError(error);
        else throw error;
      });
    },
    async stop() {
      const active = running;
      running = undefined;
      await active?.stop();
    },
    async sendMessage(chatId, text) {
      if (!running) {
        throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
      }
      await running.send(chatId, text);
    },
    async sendFile(chatId, file) {
      if (!running) {
        throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
      }
      await running.sendFile(chatId, file);
    },
  };
}
