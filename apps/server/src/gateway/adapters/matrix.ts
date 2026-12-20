import { AppError } from "../../errors.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import { outboundFileKind } from "./file-kind.ts";
import {
  createDefaultMatrixPort,
  type MatrixInboundUpdate,
  type MatrixPort,
  type MatrixPortInput,
} from "./matrix-port.ts";
import {
  catchAndLog,
  chunkText,
  connectionConfig,
  logFailure,
  readOptionalSecret,
  requiredString,
  threadIdOf,
} from "./shared.ts";

export type MatrixDeps = {
  createPort?: (input: MatrixPortInput) => MatrixPort | Promise<MatrixPort>;
};

const MAX_MESSAGE_LENGTH = 4000;

type MatrixState = {
  port?: MatrixPort | undefined;
  userId?: string | undefined;
  startedAt: number;
};

function requireMatrixPort(state: MatrixState): MatrixPort {
  if (!state.port) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return state.port;
}

function matrixInputOf(context: GatewayAdapterContext): MatrixPortInput {
  const config = connectionConfig(context);
  const homeserverUrl = requiredString(config.homeserverUrl, "homeserverUrl");
  const matrixUserId = requiredString(config.matrixUserId, "matrixUserId");
  const accessToken = readOptionalSecret(context, "accessToken");
  const password =
    accessToken === undefined ? context.resolveSecret("password") : undefined;
  return {
    homeserverUrl,
    matrixUserId,
    e2ee: config.e2ee === true,
    ...(accessToken !== undefined && { accessToken }),
    ...(password !== undefined && { password }),
  };
}

async function handleMatrixMessage(
  context: GatewayAdapterContext,
  state: MatrixState,
  update: MatrixInboundUpdate,
): Promise<void> {
  if (state.userId !== undefined && update.senderId === state.userId) return;
  if (update.ts < state.startedAt) return;
  const files = update.files ?? [];
  if (update.body.trim().length === 0 && files.length === 0) return;
  const port = requireMatrixPort(state);
  const isGroup = update.joinedMembers > 2;
  const mentioned =
    state.userId !== undefined &&
    (update.mentions.includes(state.userId) ||
      update.body.includes(state.userId));
  await context.callbacks.onMessage({
    externalMessageId: update.eventId,
    externalChatId: update.roomId,
    externalThreadId: update.threadId,
    externalChatTitle: update.roomTitle,
    externalUserId: update.senderId,
    externalLabel: update.senderLabel,
    bodyText: update.body,
    isGroup,
    mentionedBot: !isGroup || mentioned,
    sentAt: update.ts,
    ...(files.length === 0
      ? {}
      : {
          files: files.map((file) => ({
            name: file.name,
            mimeType: file.mimeType,
            size: file.size,
            download: () => port.downloadFile(file.url, file.encryptedFile),
          })),
        }),
  });
}

async function startMatrix(
  context: GatewayAdapterContext,
  state: MatrixState,
  deps: MatrixDeps,
): Promise<void> {
  const input = matrixInputOf(context);
  const port = await (deps.createPort?.(input) ??
    createDefaultMatrixPort(input));
  state.port = port;
  state.startedAt = Date.now();
  state.userId = port.userId;
  port.onMessage((update) => {
    catchAndLog(
      handleMatrixMessage(context, state, update),
      context.logger,
      "Matrix message failed",
      { roomId: update.roomId },
    );
  });
  port.onError((error) => {
    logFailure(context.logger, "Matrix client error", error);
  });
  await port.start();
  state.userId = port.userId;
}

export function createMatrixAdapter(
  context: GatewayAdapterContext,
  deps: MatrixDeps = {},
): GatewayAdapter {
  const state: MatrixState = { startedAt: 0 };
  return {
    supportsButtons: false,
    async start() {
      await startMatrix(context, state, deps);
    },
    async stop() {
      const active = state.port;
      state.port = undefined;
      state.userId = undefined;
      active?.stop();
    },
    async send(message) {
      const active = requireMatrixPort(state);
      const threadId = threadIdOf(message.externalThreadId);
      for (const chunk of chunkText(message.bodyText, MAX_MESSAGE_LENGTH)) {
        await active.sendMessage(message.externalChatId, chunk, threadId);
      }
    },
    async sendTyping(target) {
      const active = state.port;
      if (!active) return;
      await active.sendTyping(target.externalChatId);
    },
    async sendFile(target, file) {
      const active = requireMatrixPort(state);
      await active.sendFile(
        target.externalChatId,
        file,
        outboundFileKind(file) === "image" ? "image" : "file",
        threadIdOf(target.externalThreadId),
      );
    },
  };
}
