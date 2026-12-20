import { locales } from "@felis/shared";
import { AppError } from "../../errors.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import { outboundFileKind } from "./file-kind.ts";
import { telegramCommands } from "./native-commands.ts";
import {
  catchAndLog,
  connectionConfig,
  logFailure,
  parseApprovalButton,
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
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMentioned(body: string, username: string | undefined): boolean {
  if (!username) return false;
  const name = username.replace(/^@/, "");
  if (!name) return false;
  return new RegExp(`@${escapeRegExp(name)}(?!\\w)`, "i").test(body);
}

function requireTelegramPort(state: TelegramState): TelegramPort {
  if (!state.port) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return state.port;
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
  const port = requireTelegramPort(state);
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
  catchAndLog(
    port.startPolling((username) => {
      if (username) state.botUsername = username;
    }),
    context.logger,
    "Telegram polling stopped unexpectedly",
  );
}

export function createTelegramAdapter(
  context: GatewayAdapterContext,
  deps: TelegramDeps = {},
): GatewayAdapter {
  const state: TelegramState = {
    botUsername: connectionConfig(context).botUsername,
  };
  const streams = createTelegramStreams();
  return {
    supportsButtons: true,
    async start() {
      state.botUsername = connectionConfig(context).botUsername;
      await startTelegram(context, state, deps);
    },
    async stop() {
      const active = state.port;
      state.port = undefined;
      streams.reset();
      await active?.stopPolling();
    },
    async send(message) {
      const active = requireTelegramPort(state);
      const threadId = threadIdOf(message.externalThreadId);
      for (const chunk of telegramChunks(message.bodyText)) {
        await active.sendMessage(message.externalChatId, chunk, threadId);
      }
    },
    async sendApproval(prompt) {
      const active = requireTelegramPort(state);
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
      await streams.update(requireTelegramPort(state), message);
    },
    async finishStream(message) {
      await streams.finish(requireTelegramPort(state), message);
    },
    async sendFile(target, file) {
      const active = requireTelegramPort(state);
      await active.sendFile(
        target.externalChatId,
        file,
        outboundFileKind(file) === "image" ? "photo" : "document",
        threadIdOf(target.externalThreadId),
      );
    },
  };
}
