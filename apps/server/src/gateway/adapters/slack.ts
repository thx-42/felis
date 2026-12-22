import { gatewaySlackCommands } from "@felis/shared";
import { AppError } from "../../errors.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import { catchAndLog, chunkText, logFailure, threadIdOf } from "./shared.ts";
import {
  createDefaultSlackPort,
  type SlackActionUpdate,
  type SlackCommandUpdate,
  type SlackEventUpdate,
  type SlackPort,
} from "./slack-port.ts";
import { slackText } from "./slack-text.ts";

export type SlackDeps = {
  createPort?: (botToken: string, appToken: string) => SlackPort;
};

const MAX_MESSAGE_LENGTH = 4000;

const slackCommandText: Record<string, string> = Object.fromEntries(
  Object.entries(gatewaySlackCommands).map(([name, command]) => [
    command,
    `/${name}`,
  ]),
);

function commandBodyText(command: string, text: string): string {
  const wire = command.startsWith("/") ? command : `/${command}`;
  const canonical = slackCommandText[wire.toLowerCase()] ?? wire;
  const rest = text.trim();
  return rest.length > 0 ? `${canonical} ${rest}` : canonical;
}

type SlackState = {
  port?: SlackPort | undefined;
  botUserId?: string | undefined;
  seenEvents: Set<string>;
};

function rememberEvent(seen: Set<string>, key: string): boolean {
  if (seen.has(key)) return false;
  seen.add(key);
  if (seen.size > 500) {
    const oldest = seen.values().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
  return true;
}

function requireSlackPort(state: SlackState): SlackPort {
  if (!state.port) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return state.port;
}

async function handleSlackEvent(
  context: GatewayAdapterContext,
  state: SlackState,
  update: SlackEventUpdate,
): Promise<void> {
  if (update.botId !== undefined) return;
  if (update.subtype !== undefined && update.subtype !== "file_share") return;
  if (update.userId === undefined) return;
  if (state.botUserId !== undefined && update.userId === state.botUserId)
    return;
  const files = update.files ?? [];
  if (update.text.trim().length === 0 && files.length === 0) return;
  if (!rememberEvent(state.seenEvents, `${update.channelId}:${update.ts}`)) {
    return;
  }
  const isGroup = update.channelType !== "im";
  const mentioned =
    update.kind === "app_mention" ||
    !isGroup ||
    (state.botUserId !== undefined &&
      update.text.includes(`<@${state.botUserId}>`));
  const port = requireSlackPort(state);
  await context.callbacks.onMessage({
    externalMessageId: update.ts,
    externalChatId: update.channelId,
    externalThreadId: update.threadTs,
    externalUserId: update.userId,
    externalLabel: update.userLabel,
    bodyText: slackText(update.text),
    botExternalId: state.botUserId,
    isGroup,
    mentionedBot: mentioned,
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

async function handleSlackAction(
  context: GatewayAdapterContext,
  update: SlackActionUpdate,
): Promise<void> {
  await update.ack();
  let allow: boolean | undefined;
  if (update.actionId === "gw_allow") allow = true;
  else if (update.actionId === "gw_deny") allow = false;
  if (allow === undefined || update.value.length === 0) return;
  await context.callbacks.onApproval({
    toolCallId: update.value,
    allow,
    externalChatId: update.channelId,
    externalThreadId: update.threadTs,
    externalUserId: update.userId,
    externalLabel: update.userLabel,
  });
}

async function handleSlackCommand(
  context: GatewayAdapterContext,
  update: SlackCommandUpdate,
): Promise<void> {
  await update.ack();
  await context.callbacks.onMessage({
    externalMessageId:
      update.triggerId ?? `slash:${update.command}:${Date.now()}`,
    externalChatId: update.channelId,
    externalUserId: update.userId,
    externalLabel: update.userLabel,
    bodyText: commandBodyText(update.command, update.text),
    isGroup: !update.channelId.startsWith("D"),
    mentionedBot: true,
  });
}

function wirePort(
  context: GatewayAdapterContext,
  state: SlackState,
  deps: SlackDeps,
): SlackPort {
  const botToken = context.resolveSecret("botToken");
  const appToken = context.resolveSecret("appToken");
  const port =
    deps.createPort?.(botToken, appToken) ??
    createDefaultSlackPort(botToken, appToken);
  state.port = port;
  port.onEvent((update) => {
    catchAndLog(
      handleSlackEvent(context, state, update),
      context.logger,
      "Slack message failed",
      { channelId: update.channelId },
    );
  });
  port.onAction((update) => {
    catchAndLog(
      handleSlackAction(context, update),
      context.logger,
      "Slack approval failed",
      { channelId: update.channelId },
    );
  });
  port.onCommand((update) => {
    catchAndLog(
      handleSlackCommand(context, update),
      context.logger,
      "Slack command failed",
      { channelId: update.channelId },
    );
  });
  port.onError((error) => {
    logFailure(context.logger, "Slack client error", error);
  });
  return port;
}

export function createSlackAdapter(
  context: GatewayAdapterContext,
  deps: SlackDeps = {},
): GatewayAdapter {
  const state: SlackState = { seenEvents: new Set() };
  return {
    supportsButtons: true,
    async start() {
      const port = wirePort(context, state, deps);
      state.botUserId = await port.start();
    },
    async stop() {
      const active = state.port;
      state.port = undefined;
      state.botUserId = undefined;
      await active?.stop();
    },
    async send(message) {
      const active = requireSlackPort(state);
      const threadTs = threadIdOf(message.externalThreadId);
      for (const chunk of chunkText(message.bodyText, MAX_MESSAGE_LENGTH)) {
        await active.postMessage({
          channelId: message.externalChatId,
          text: chunk,
          threadTs,
        });
      }
    },
    async sendApproval(prompt) {
      const active = requireSlackPort(state);
      await active.postApproval({
        channelId: prompt.externalChatId,
        summary: prompt.summary,
        buttons: [
          {
            text: prompt.allowLabel,
            actionId: "gw_allow",
            value: prompt.toolCallId,
            style: "primary",
          },
          {
            text: prompt.denyLabel,
            actionId: "gw_deny",
            value: prompt.toolCallId,
            style: "danger",
          },
        ],
        threadTs: threadIdOf(prompt.externalThreadId),
      });
    },
    async sendFile(target, file) {
      const active = requireSlackPort(state);
      await active.postFile({
        channelId: target.externalChatId,
        file,
        threadTs: threadIdOf(target.externalThreadId),
      });
    },
  };
}
