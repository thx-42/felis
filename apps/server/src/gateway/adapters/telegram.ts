import { locales } from "@felis/shared";
import { translate } from "../../i18n/i18n.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import { outboundFileKind } from "./file-kind.ts";
import { telegramCommands } from "./native-commands.ts";
import {
  catchAndLog,
  connectionConfig,
  logFailure,
  parseApprovalButton,
  requirePort,
  threadIdOf,
} from "./shared.ts";
import { telegramChunks } from "./telegram-markdown.ts";
import {
  createDefaultTelegramPort,
  type TelegramCallbackUpdate,
  type TelegramInboundUpdate,
  type TelegramPort,
} from "./telegram-port.ts";
import { createTelegramStreams } from "./telegram-stream.ts";

export type TelegramDeps = {
  createPort?: (token: string) => TelegramPort;
};

type TelegramState = {
  port?: TelegramPort | undefined;
  botUsername?: string | undefined;
  stopped: boolean;
  retryTimer?: ReturnType<typeof setTimeout> | undefined;
  retryAttempt: number;
};

const POLL_RETRY_BASE_MS = 1_000;
const POLL_RETRY_MAX_MS = 60_000;
/** Polling that held this long starts its waits over at the next failure. */
const POLL_STEADY_MS = 5 * 60_000;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMentioned(body: string, username: string | undefined): boolean {
  if (!username) return false;
  const name = username.replace(/^@/, "");
  if (!name) return false;
  return new RegExp(`@${escapeRegExp(name)}(?!\\w)`, "i").test(body);
}

async function handleMessage(
  context: GatewayAdapterContext,
  state: TelegramState,
  update: TelegramInboundUpdate,
): Promise<void> {
  if (update.fromIsBot || update.chatType === "channel") return;
  const files = update.files ?? [];
  const body = update.text ?? update.caption ?? "";
  if (body.trim().length === 0 && files.length === 0) return;
  const port = requirePort(state.port);
  const isGroup =
    update.chatType === "group" || update.chatType === "supergroup";
  await context.callbacks.onMessage({
    externalMessageId: update.messageId,
    externalChatId: update.chatId,
    externalThreadId: update.threadId,
    externalChatTitle: update.chatTitle,
    externalUserId: update.fromId,
    externalLabel: update.fromLabel,
    bodyText: body,
    isGroup,
    mentionedBot: !isGroup || isMentioned(body, state.botUsername),
    ...(files.length === 0
      ? {}
      : {
          files: files.map((file) => ({
            name: file.name,
            mimeType: file.mimeType,
            size: file.size,
            download: () => port.downloadFile(file.fileId),
          })),
        }),
  });
}

async function handleCallback(
  context: GatewayAdapterContext,
  state: TelegramState,
  update: TelegramCallbackUpdate,
): Promise<void> {
  const parsed = parseApprovalButton(update.data);
  if (!parsed) return;
  try {
    await context.callbacks.onApproval({
      toolCallId: parsed.toolCallId,
      allow: parsed.allow,
      externalChatId: update.chatId,
      externalThreadId: update.threadId,
      externalUserId: update.fromId,
      externalLabel: update.fromLabel,
    });
  } finally {
    await state.port?.answerCallbackQuery(update.id);
  }
}

async function registerTelegramCommands(
  context: GatewayAdapterContext,
  port: TelegramPort,
): Promise<void> {
  try {
    await port.setMyCommands(telegramCommands(context.locale));
  } catch (error) {
    logFailure(context.logger, "Telegram command registration failed", error);
    return;
  }
  for (const locale of locales) {
    try {
      await port.setMyCommands(telegramCommands(locale), locale);
    } catch (error) {
      logFailure(
        context.logger,
        "Telegram localized command registration failed",
        error,
        { locale },
      );
    }
  }
}

function retryDelay(attempt: number): number {
  return Math.min(POLL_RETRY_MAX_MS, POLL_RETRY_BASE_MS * 2 ** attempt);
}

function isTelegramTokenRefusal(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { error_code?: unknown }).error_code;
  return code === 401 || code === 403;
}

function pollTelegram(
  context: GatewayAdapterContext,
  state: TelegramState,
  port: TelegramPort,
): void {
  const startedAt = Date.now();
  void port
    .startPolling((username) => {
      if (username) state.botUsername = username;
    })
    .catch((error: unknown) => {
      if (state.stopped || state.port !== port) return;
      if (isTelegramTokenRefusal(error)) {
        logFailure(context.logger, "Telegram bot token refused", error);
        context.callbacks.onAuth?.({
          phase: "error",
          error: translate(
            context.locale,
            "gateway:errors.telegramUnauthorized",
          ),
        });
        return;
      }
      if (Date.now() - startedAt >= POLL_STEADY_MS) state.retryAttempt = 0;
      const delay = retryDelay(state.retryAttempt);
      state.retryAttempt += 1;
      logFailure(context.logger, "Telegram polling failed, retrying", error, {
        retryInMs: delay,
      });
      state.retryTimer = setTimeout(() => {
        state.retryTimer = undefined;
        if (state.stopped || state.port !== port) return;
        pollTelegram(context, state, port);
      }, delay);
    });
}

async function startTelegram(
  context: GatewayAdapterContext,
  state: TelegramState,
  deps: TelegramDeps,
): Promise<void> {
  const token = context.resolveSecret("botToken");
  const port = deps.createPort?.(token) ?? createDefaultTelegramPort(token);
  state.port = port;
  port.onMessage((update) => {
    catchAndLog(
      handleMessage(context, state, update),
      context.logger,
      "Telegram message failed",
      { chatId: update.chatId },
    );
  });
  port.onCallbackQuery((update) => {
    catchAndLog(
      handleCallback(context, state, update),
      context.logger,
      "Telegram approval failed",
      { chatId: update.chatId },
    );
  });
  port.onError((error) => {
    logFailure(context.logger, "Telegram polling error", error);
  });
  if (port.init) {
    const username = await port.init();
    if (username) state.botUsername = username;
  }
  await registerTelegramCommands(context, port);
  pollTelegram(context, state, port);
}

export function createTelegramAdapter(
  context: GatewayAdapterContext,
  deps: TelegramDeps = {},
): GatewayAdapter {
  const state: TelegramState = {
    botUsername: connectionConfig(context).botUsername,
    stopped: false,
    retryAttempt: 0,
  };
  const streams = createTelegramStreams();
  return {
    supportsButtons: true,
    async start() {
      state.stopped = false;
      state.retryAttempt = 0;
      state.botUsername = connectionConfig(context).botUsername;
      await startTelegram(context, state, deps);
    },
    async stop() {
      state.stopped = true;
      if (state.retryTimer !== undefined) {
        clearTimeout(state.retryTimer);
        state.retryTimer = undefined;
      }
      const active = state.port;
      state.port = undefined;
      streams.reset();
      await active?.stopPolling();
    },
    async send(message) {
      const active = requirePort(state.port);
      const threadId = threadIdOf(message.externalThreadId);
      for (const chunk of telegramChunks(message.bodyText)) {
        await active.sendMessage(message.externalChatId, chunk, threadId);
      }
    },
    async sendApproval(prompt) {
      const active = requirePort(state.port);
      await active.sendButtons(
        prompt.externalChatId,
        prompt.summary,
        [
          { text: prompt.allowLabel, data: `gw:allow:${prompt.toolCallId}` },
          { text: prompt.denyLabel, data: `gw:deny:${prompt.toolCallId}` },
        ],
        threadIdOf(prompt.externalThreadId),
      );
    },
    async sendTyping(target) {
      const active = state.port;
      if (!active) return;
      await active.sendChatAction(
        target.externalChatId,
        "typing",
        threadIdOf(target.externalThreadId),
      );
    },
    async streamReply(message) {
      await streams.update(requirePort(state.port), message);
    },
    async finishStream(message) {
      await streams.finish(requirePort(state.port), message);
    },
    async sendFile(target, file) {
      const active = requirePort(state.port);
      await active.sendFile(
        target.externalChatId,
        file,
        outboundFileKind(file) === "image" ? "photo" : "document",
        threadIdOf(target.externalThreadId),
      );
    },
  };
}
