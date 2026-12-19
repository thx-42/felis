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
  normalizeGatewayFile,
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

const RECONNECT_DELAY_MS = 2_000;

type BaileysState = {
  port?: BaileysPort | undefined;
  mode: "phone" | "qr";
  stopped: boolean;
  reconnectTimer?: ReturnType<typeof setTimeout> | undefined;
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
  if (stamp === null || stamp === undefined) return undefined;
  const num = typeof stamp === "number" ? stamp : Number(stamp.toString());
  return Number.isFinite(num) ? num * 1000 : undefined;
}

function bareJid(jid: string): string {
  return jid.replace(/:[^@]+(?=@)/, "");
}

function isBotMentioned(
  raw: BaileysRawMessage,
  botJid: string | undefined,
): boolean {
  if (!botJid) return false;
  const target = bareJid(botJid);
  const mentioned =
    raw.message?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
  return mentioned.some((jid) => bareJid(jid) === target);
}

function inboundOf(
  raw: BaileysRawMessage,
  botJid: string | undefined,
): GatewayInboundMessage | undefined {
  const key = raw.key;
  if (!key || key.fromMe === true) return undefined;
  const remoteJid = key.remoteJid;
  if (!remoteJid || remoteJid === "status@broadcast") return undefined;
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
    mentionedBot: !isGroup || isBotMentioned(raw, botJid),
    sentAt: sentAtOf(raw),
  };
}

async function handleMessages(
  context: GatewayAdapterContext,
  state: BaileysState,
  messages: BaileysRawMessage[],
): Promise<void> {
  const botJid = state.port?.getBotJid?.();
  for (const raw of messages) {
    const message = inboundOf(raw, botJid);
    if (message) await context.callbacks.onMessage(message);
  }
}

function scheduleReconnect(
  context: GatewayAdapterContext,
  state: BaileysState,
  deps: WhatsAppBaileysDeps,
): void {
  if (state.stopped || state.reconnectTimer !== undefined) return;
  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = undefined;
    if (state.stopped) return;
    const prev = state.port;
    state.port = undefined;
    void prev?.stop().catch(() => {});
    catchAndLog(
      startBaileys(context, state, deps),
      context.logger,
      "WhatsApp reconnect failed",
    );
  }, RECONNECT_DELAY_MS);
}

function handleConnectionUpdate(
  context: GatewayAdapterContext,
  state: BaileysState,
  deps: WhatsAppBaileysDeps,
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
  if (update.connection === "close") {
    if (update.loggedOut) {
      context.callbacks.onAuth?.({ phase: "error", error: "logged_out" });
      return;
    }
    scheduleReconnect(context, state, deps);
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
    handleConnectionUpdate(context, state, deps, update);
  });
  port.onMessagesUpsert((messages) => {
    catchAndLog(
      handleMessages(context, state, messages),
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
    stopped: false,
  };
  return {
    supportsButtons: false,
    async start() {
      state.stopped = false;
      await startBaileys(context, state, deps);
    },
    async stop() {
      state.stopped = true;
      if (state.reconnectTimer !== undefined) {
        clearTimeout(state.reconnectTimer);
        state.reconnectTimer = undefined;
      }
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
    async sendFile(target, file) {
      const active = requirePort(state);
      await active.sendFile(target.externalChatId, normalizeGatewayFile(file));
    },
    async sendTyping(target) {
      const active = state.port;
      if (!active) return;
      await active.sendTyping(target.externalChatId);
    },
  };
}
