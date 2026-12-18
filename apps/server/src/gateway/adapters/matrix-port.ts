import {
  ClientEvent,
  ContentHelpers,
  createClient,
  EventType,
  type MatrixClient,
  type MatrixEvent,
  MatrixEventEvent,
  RelationType,
  type Room,
  RoomEvent,
  SyncState,
} from "matrix-js-sdk";
import { AppError } from "../../errors.ts";
import { assertEgressAllowed } from "../../net/egress.ts";
import type { GatewayFile } from "../types.ts";
import { type MatrixFileKind, sendMatrixFile } from "./matrix-file.ts";

export type MatrixPortInput = {
  homeserverUrl: string;
  matrixUserId: string;
  e2ee: boolean;
  accessToken?: string | undefined;
  password?: string | undefined;
};

export type MatrixInboundUpdate = {
  eventId: string;
  roomId: string;
  roomTitle?: string | undefined;
  senderId: string;
  senderLabel?: string | undefined;
  body: string;
  ts: number;
  joinedMembers: number;
  mentions: string[];
  threadId?: string | undefined;
};

export type MatrixPort = {
  readonly userId: string;
  onMessage(handler: (update: MatrixInboundUpdate) => void): void;
  onError(handler: (error: unknown) => void): void;
  start(): Promise<void>;
  stop(): void;
  sendMessage(roomId: string, body: string, threadId?: string): Promise<void>;
  sendFile(
    roomId: string,
    file: GatewayFile,
    kind: MatrixFileKind,
    threadId?: string,
  ): Promise<void>;
  sendTyping(roomId: string): Promise<void>;
};

type MatrixHandlers = {
  message?: ((update: MatrixInboundUpdate) => void) | undefined;
  error?: ((error: unknown) => void) | undefined;
};

function appError(message: string): AppError {
  return new AppError("MATRIX_CONNECTION_FAILED", "common:errors.internal", {
    cause: new Error(message),
  });
}

async function loginClient(input: MatrixPortInput): Promise<MatrixClient> {
  const loginClient = createClient({
    baseUrl: input.homeserverUrl,
    userId: input.matrixUserId,
  });
  if (input.password === undefined) {
    throw appError("Matrix needs an access token or a password");
  }
  const login = await loginClient.loginRequest({
    type: "m.login.password",
    identifier: { type: "m.id.user", user: input.matrixUserId },
    password: input.password,
    initial_device_display_name: "felis",
  });
  const client = createClient({
    baseUrl: input.homeserverUrl,
    userId: login.user_id,
    accessToken: login.access_token,
    deviceId: login.device_id,
  });
  if (input.e2ee) await client.initRustCrypto({ useIndexedDB: false });
  return client;
}

async function tokenClient(
  input: MatrixPortInput,
  accessToken: string,
): Promise<MatrixClient> {
  if (!input.e2ee) {
    return createClient({
      baseUrl: input.homeserverUrl,
      userId: input.matrixUserId,
      accessToken,
    });
  }
  const probe = createClient({
    baseUrl: input.homeserverUrl,
    userId: input.matrixUserId,
    accessToken,
  });
  const who = await probe.whoami();
  if (!who.device_id) {
    throw appError("Matrix whoami returned no device id for E2EE");
  }
  const client = createClient({
    baseUrl: input.homeserverUrl,
    userId: who.user_id,
    accessToken,
    deviceId: who.device_id,
  });
  await client.initRustCrypto({ useIndexedDB: false });
  return client;
}

async function connectMatrix(input: MatrixPortInput): Promise<MatrixClient> {
  await assertEgressAllowed(input.homeserverUrl);
  if (input.accessToken !== undefined) {
    return tokenClient(input, input.accessToken);
  }
  if (input.password === undefined) {
    throw appError("Matrix needs an access token or a password");
  }
  return loginClient(input);
}

function timelineUpdateOf(
  event: MatrixEvent,
  room: Room,
): MatrixInboundUpdate | undefined {
  if (event.getType() !== EventType.RoomMessage) return undefined;
  const eventId = event.getId();
  const senderId = event.getSender();
  if (!eventId || !senderId) return undefined;
  const content = event.getContent();
  const body = typeof content.body === "string" ? content.body : "";
  if (body.trim().length === 0) return undefined;
  const relation = content["m.relates_to"];
  const threadId =
    relation?.rel_type === RelationType.Thread ? relation.event_id : undefined;
  const member = room.getMember(senderId);
  return {
    eventId,
    roomId: room.roomId,
    roomTitle: room.name || undefined,
    senderId,
    senderLabel: member?.name || undefined,
    body,
    ts: event.getTs(),
    joinedMembers: room.getJoinedMemberCount(),
    mentions: content["m.mentions"]?.user_ids ?? [],
    threadId,
  };
}

function emitTimelineEvent(
  event: MatrixEvent,
  room: Room,
  ownUserId: string,
  handlers: MatrixHandlers,
): void {
  const update = timelineUpdateOf(event, room);
  if (!update || update.senderId === ownUserId) return;
  handlers.message?.(update);
}

function wireClient(
  client: MatrixClient,
  ownUserId: string,
  handlers: MatrixHandlers,
): void {
  client.on(RoomEvent.Timeline, (event, room, toStart, removed) => {
    if (!room || toStart === true || removed) return;
    if (event.isEncrypted()) {
      event.once(MatrixEventEvent.Decrypted, (decrypted) => {
        emitTimelineEvent(decrypted, room, ownUserId, handlers);
      });
      return;
    }
    emitTimelineEvent(event, room, ownUserId, handlers);
  });
  client.on(ClientEvent.Sync, (state) => {
    if (state === SyncState.Error) {
      handlers.error?.(appError("Matrix sync failed"));
    }
  });
}

export function createDefaultMatrixPort(input: MatrixPortInput): MatrixPort {
  let client: MatrixClient | undefined;
  let ownUserId = input.matrixUserId;
  const handlers: MatrixHandlers = {};
  return {
    get userId() {
      return ownUserId;
    },
    onMessage(handler) {
      handlers.message = handler;
    },
    onError(handler) {
      handlers.error = handler;
    },
    async start() {
      const active = await connectMatrix(input);
      client = active;
      ownUserId = active.getUserId() ?? input.matrixUserId;
      wireClient(active, ownUserId, handlers);
      await active.startClient({ threadSupport: true, lazyLoadMembers: true });
    },
    stop() {
      const active = client;
      client = undefined;
      active?.stopClient();
    },
    async sendMessage(roomId, body, threadId) {
      const active = client;
      if (!active) {
        throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
      }
      const content = ContentHelpers.makeTextMessage(body);
      if (threadId !== undefined && threadId.length > 0) {
        await active.sendMessage(roomId, threadId, content);
        return;
      }
      await active.sendMessage(roomId, content);
    },
    async sendFile(roomId, file, kind, threadId) {
      const active = client;
      if (!active) {
        throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
      }
      await sendMatrixFile(active, roomId, file, kind, threadId);
    },
    async sendTyping(roomId) {
      const active = client;
      if (!active) return;
      await active.sendTyping(roomId, true, 20_000);
    },
  };
}
