import { join } from "node:path";
import { AppError } from "../../errors.ts";
import type {
  GatewayAdapter,
  GatewayAdapterContext,
  GatewayInboundMessage,
} from "../types.ts";
import {
  catchAndLog,
  chunkText,
  connectionConfig,
  logFailure,
  requiredString,
} from "./shared.ts";
import {
  type BaileysConnectionUpdate,
  type BaileysPort,
  type BaileysRawMessage,
  createBaileysPort,
} from "./whatsapp-baileys-port.ts";

export type WhatsAppBaileysDeps = {
  createPort?: (options: {
    authDir: string;
  }) => Promise<BaileysPort> | BaileysPort;
};

const MAX_MESSAGE_LENGTH = 4000;
const PAIRING_CODE_TTL_MS = 180_000;
const QR_TTL_MS = 60_000;

type BaileysState = {
  port?: BaileysPort | undefined;
  mode: "phone" | "qr";
};

function requirePort(state: BaileysState): BaileysPort {
  if (!state.port) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return state.port;
}

function bodyOf(raw: BaileysRawMessage): string {
  const content = raw.message;
  return content?.conversation ?? content?.extendedTextMessage?.text ?? "";
}

function sentAtOf(raw: BaileysRawMessage): number | undefined {
  const stamp = raw.messageTimestamp;
  return typeof stamp === "number" && Number.isFinite(stamp)
    ? stamp * 1000
    : undefined;
}

function inboundOf(raw: BaileysRawMessage): GatewayInboundMessage | undefined {
  const key = raw.key;
  if (!key || key.fromMe === true) return undefined;
  const remoteJid = key.remoteJid;
  if (!remoteJid) return undefined;
  const body = bodyOf(raw);
  if (body.trim().length === 0) return undefined;
  const isGroup = remoteJid.endsWith("@g.us");
  return {
    externalMessageId: key.id ?? "",
    externalChatId: remoteJid,
    externalUserId: key.participant ?? remoteJid,
    externalLabel: raw.pushName ?? undefined,
    bodyText: body,
    isGroup,
    mentionedBot: !isGroup,
    sentAt: sentAtOf(raw),
  };
}

async function handleMessages(
  context: GatewayAdapterContext,
  messages: BaileysRawMessage[],
): Promise<void> {
  for (const raw of messages) {
    const message = inboundOf(raw);
    if (message) await context.callbacks.onMessage(message);
  }
}

function handleConnectionUpdate(
  context: GatewayAdapterContext,
  state: BaileysState,
  update: BaileysConnectionUpdate,
): void {
  if (update.qr !== undefined && state.mode === "qr") {
    context.callbacks.onAuth?.({
      phase: "qr",
      qr: update.qr,
      expiresAt: Date.now() + QR_TTL_MS,
    });
  }
  if (update.connection === "open") {
    context.callbacks.onAuth?.({ phase: "connected" });
  }
}

async function requestPhonePairing(
  context: GatewayAdapterContext,
  port: BaileysPort,
): Promise<void> {
  const configured = requiredString(
    connectionConfig(context).phoneNumber,
    "phoneNumber",
  );
  const digits = configured.replace(/\D/g, "");
  if (digits.length === 0) {
    throw new AppError("INVALID_GATEWAY_CONFIG", "common:errors.internal", {
      cause: new Error("phoneNumber must contain digits"),
    });
  }
  const pairingCode = await port.requestPairingCode(digits);
  context.callbacks.onAuth?.({
    phase: "pairing_code",
    pairingCode,
    expiresAt: Date.now() + PAIRING_CODE_TTL_MS,
  });
}

async function startBaileys(
  context: GatewayAdapterContext,
  state: BaileysState,
  deps: WhatsAppBaileysDeps,
): Promise<void> {
  const authDir = join(
    context.dataDir,
    "gateway",
    "whatsapp",
    context.connection.id,
  );
  const port = await (deps.createPort?.({ authDir }) ??
    createBaileysPort({ authDir }));
  state.port = port;
  port.onConnectionUpdate((update) => {
    handleConnectionUpdate(context, state, update);
  });
  port.onMessagesUpsert((messages) => {
    catchAndLog(
      handleMessages(context, messages),
      context.logger,
      "WhatsApp message failed",
    );
  });
  port.onError((error) => {
    logFailure(context.logger, "WhatsApp connection error", error);
  });
  if (state.mode === "phone" && !port.registered) {
    await requestPhonePairing(context, port);
  }
}

export function createWhatsAppBaileysAdapter(
  context: GatewayAdapterContext,
  deps: WhatsAppBaileysDeps = {},
): GatewayAdapter {
  const state: BaileysState = {
    mode: context.connection.mode === "qr" ? "qr" : "phone",
  };
  return {
    supportsButtons: false,
    async start() {
      await startBaileys(context, state, deps);
    },
    async stop() {
      const active = state.port;
      state.port = undefined;
      await active?.stop();
    },
    async send(message) {
      const active = requirePort(state);
      for (const chunk of chunkText(message.bodyText, MAX_MESSAGE_LENGTH)) {
        await active.sendMessage(message.externalChatId, chunk);
      }
    },
    async sendTyping(target) {
      const active = state.port;
      if (!active) return;
      await active.sendTyping(target.externalChatId);
    },
  };
}
