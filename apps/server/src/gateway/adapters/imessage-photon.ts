import { AppError } from "../../errors.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import {
  createDefaultImessagePhotonPort,
  type ImessagePhotonInbound,
  type ImessagePhotonPort,
  type ImessagePhotonPortInput,
} from "./imessage-photon-port.ts";
import {
  catchAndLog,
  chunkText,
  connectionConfig,
  logFailure,
  normalizeGatewayFile,
  requiredString,
} from "./shared.ts";

export type ImessagePhotonDeps = {
  createPort?: (
    input: ImessagePhotonPortInput,
  ) => ImessagePhotonPort | Promise<ImessagePhotonPort>;
};

const MAX_MESSAGE_LENGTH = 4000;

type PhotonState = { port?: ImessagePhotonPort | undefined };

function requirePort(state: PhotonState): ImessagePhotonPort {
  if (!state.port) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return state.port;
}

function photonInputOf(
  context: GatewayAdapterContext,
): ImessagePhotonPortInput {
  const config = connectionConfig(context);
  return {
    projectId: requiredString(config.photonProjectId, "photonProjectId"),
    projectSecret: context.resolveSecret("projectSecret"),
  };
}

async function handleMessage(
  context: GatewayAdapterContext,
  update: ImessagePhotonInbound,
): Promise<void> {
  const files = update.files ?? [];
  if (update.bodyText.trim().length === 0 && files.length === 0) return;
  await context.callbacks.onMessage({
    externalMessageId: update.messageId,
    externalChatId: update.chatId,
    externalUserId: update.senderId,
    externalLabel: update.senderId,
    bodyText: update.bodyText,
    isGroup: update.isGroup,
    mentionedBot: !update.isGroup,
    sentAt: update.sentAt,
    ...(files.length === 0
      ? {}
      : {
          files: files.map((file) => ({
            name: file.name,
            mimeType: file.mimeType,
            size: file.size,
            download: () => file.read(),
          })),
        }),
  });
}

export function createImessagePhotonAdapter(
  context: GatewayAdapterContext,
  deps: ImessagePhotonDeps = {},
): GatewayAdapter {
  const state: PhotonState = {};
  return {
    supportsButtons: false,
    async start() {
      const input = photonInputOf(context);
      const port =
        (await deps.createPort?.(input)) ??
        createDefaultImessagePhotonPort(input);
      state.port = port;
      port.onError((error) => {
        logFailure(context.logger, "Photon iMessage stream error", error);
      });
      await port.start((update) => {
        catchAndLog(
          handleMessage(context, update),
          context.logger,
          "Photon iMessage message failed",
          { chatId: update.chatId },
        );
      });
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
    async sendFile(target, file) {
      const active = requirePort(state);
      await active.sendFile(target.externalChatId, normalizeGatewayFile(file));
    },
  };
}
