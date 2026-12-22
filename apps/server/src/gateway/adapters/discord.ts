import { AppError } from "../../errors.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import {
  createDefaultDiscordPort,
  type DiscordCommandUpdate,
  type DiscordInboundUpdate,
  type DiscordInteractionUpdate,
  type DiscordPort,
} from "./discord-port.ts";
import { discordCommands } from "./native-commands.ts";
import {
  catchAndLog,
  chunkText,
  logFailure,
  parseApprovalButton,
  threadIdOf,
} from "./shared.ts";

export type DiscordDeps = {
  createPort?: () => DiscordPort;
};

const MAX_MESSAGE_LENGTH = 1950;

type DiscordState = {
  port?: DiscordPort | undefined;
  botUserId?: string | undefined;
};

function requireDiscordPort(state: DiscordState): DiscordPort {
  if (!state.port) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return state.port;
}

async function handleMessage(
  context: GatewayAdapterContext,
  state: DiscordState,
  update: DiscordInboundUpdate,
): Promise<void> {
  if (update.authorIsBot) return;
  const files = update.attachments ?? [];
  if (update.content.trim().length === 0 && files.length === 0) return;
  const port = requireDiscordPort(state);
  const isGroup = update.guildId !== null;
  const chatId = update.isThread
    ? (update.parentId ?? update.channelId)
    : update.channelId;
  const botUserId = state.botUserId ?? state.port?.getBotUserId();
  if (botUserId !== undefined) state.botUserId = botUserId;
  await context.callbacks.onMessage({
    externalMessageId: update.messageId,
    externalChatId: chatId,
    externalThreadId: update.isThread ? update.channelId : undefined,
    externalUserId: update.authorId,
    externalLabel: update.authorLabel,
    bodyText: update.content,
    botExternalId: botUserId,
    isGroup,
    mentionedBot:
      !isGroup ||
      (botUserId !== undefined && update.mentionedUserIds.includes(botUserId)),
    sentAt: update.createdTimestamp,
    ...(files.length === 0
      ? {}
      : {
          files: files.map((file) => ({
            name: file.name,
            mimeType: file.mimeType,
            size: file.size,
            download: () => port.downloadFile(file.url),
          })),
        }),
  });
}

async function handleInteraction(
  context: GatewayAdapterContext,
  update: DiscordInteractionUpdate,
): Promise<void> {
  const parsed = parseApprovalButton(update.customId);
  if (!parsed) return;
  await update.defer();
  await context.callbacks.onApproval({
    toolCallId: parsed.toolCallId,
    allow: parsed.allow,
    externalChatId: update.chatId,
    externalThreadId: update.threadId,
    externalUserId: update.userId,
    externalLabel: update.userLabel,
  });
}

async function handleCommand(
  context: GatewayAdapterContext,
  update: DiscordCommandUpdate,
): Promise<void> {
  await update.defer();
  const handle = update.handle?.trim();
  const bodyText =
    handle !== undefined && handle.length > 0
      ? `/${update.commandName} ${handle}`
      : `/${update.commandName}`;
  await context.callbacks.onMessage({
    externalMessageId: update.interactionId,
    externalChatId: update.chatId,
    externalThreadId: update.threadId,
    externalUserId: update.userId,
    externalLabel: update.userLabel,
    bodyText,
    isGroup: update.guildId !== null,
    mentionedBot: true,
  });
}

async function registerDiscordCommands(
  context: GatewayAdapterContext,
  port: DiscordPort,
): Promise<void> {
  try {
    await port.setCommands(discordCommands());
  } catch (error) {
    logFailure(context.logger, "Discord command registration failed", error);
  }
}

function wirePort(
  context: GatewayAdapterContext,
  state: DiscordState,
  deps: DiscordDeps,
): DiscordPort {
  const port = deps.createPort?.() ?? createDefaultDiscordPort();
  state.port = port;
  port.onMessage((update) => {
    catchAndLog(
      handleMessage(context, state, update),
      context.logger,
      "Discord message failed",
      { chatId: update.channelId },
    );
  });
  port.onInteraction((update) => {
    catchAndLog(
      handleInteraction(context, update),
      context.logger,
      "Discord approval failed",
      { chatId: update.chatId },
    );
  });
  port.onCommand((update) => {
    catchAndLog(
      handleCommand(context, update),
      context.logger,
      "Discord command failed",
      { chatId: update.chatId },
    );
  });
  port.onError((error) => {
    logFailure(context.logger, "Discord client error", error);
  });
  return port;
}

export function createDiscordAdapter(
  context: GatewayAdapterContext,
  deps: DiscordDeps = {},
): GatewayAdapter {
  const state: DiscordState = {};
  return {
    supportsButtons: true,
    async start() {
      const port = wirePort(context, state, deps);
      await port.login(context.resolveSecret("botToken"));
      state.botUserId = port.getBotUserId();
      await registerDiscordCommands(context, port);
    },
    async stop() {
      const active = state.port;
      state.port = undefined;
      state.botUserId = undefined;
      await active?.destroy();
    },
    async send(message) {
      const active = requireDiscordPort(state);
      const channelId =
        threadIdOf(message.externalThreadId) ?? message.externalChatId;
      for (const chunk of chunkText(message.bodyText, MAX_MESSAGE_LENGTH)) {
        await active.sendMessage(channelId, chunk);
      }
    },
    async sendApproval(prompt) {
      const active = requireDiscordPort(state);
      await active.sendMessage(
        threadIdOf(prompt.externalThreadId) ?? prompt.externalChatId,
        prompt.summary,
        [
          {
            label: prompt.allowLabel,
            customId: `gw:allow:${prompt.toolCallId}`,
            style: "primary",
          },
          {
            label: prompt.denyLabel,
            customId: `gw:deny:${prompt.toolCallId}`,
            style: "secondary",
          },
        ],
      );
    },
    async sendTyping(target) {
      const active = state.port;
      if (!active) return;
      await active.sendTyping(
        threadIdOf(target.externalThreadId) ?? target.externalChatId,
      );
    },
    async sendFile(target, file) {
      const active = requireDiscordPort(state);
      await active.sendFile(
        threadIdOf(target.externalThreadId) ?? target.externalChatId,
        file,
      );
    },
  };
}
