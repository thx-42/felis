import { isDeepStrictEqual } from "node:util";
import {
  type CreateGatewayConnection,
  createGatewayConnectionSchema,
  type GatewayConnection,
  type GatewayPreferenceInput,
  gatewayPreferenceInputSchema,
  type UpdateGatewayConnection,
  updateGatewayConnectionSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { AppError } from "../errors.ts";
import type { GatewayService } from "../gateway/types.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type GatewayContext = Context<SessionEnv>;

function param(context: GatewayContext, name: string): string {
  const value = context.req.param(name);
  if (!value)
    throw new AppError("NOT_FOUND", "gateway:errors.connectionNotFound");
  return value;
}

/**
 * Starts or restarts an adapter without hiding why it failed: startConnection
 * already wrote `status: "error"` and `lastError`, which the overview shows.
 */
async function attempt(run: () => Promise<void>): Promise<void> {
  await run().catch(() => undefined);
}

/** The connection as this user sees it; outsiders learn nothing about it. */
function seen(
  gateway: GatewayService,
  workspaceId: string,
  userId: string,
  connectionId: string,
) {
  const overview = gateway.getOverview(workspaceId, userId);
  const connection = overview.connections.find(
    (one) => one.id === connectionId,
  );
  if (!connection) {
    throw new AppError("NOT_FOUND", "gateway:errors.connectionNotFound");
  }
  return { connection, overview };
}

/**
 * A connection whose adapter this user may drive: the workspace manages it, or
 * it is the user's own personal agent. A linked guest only reads.
 */
function manageable(
  gateway: GatewayService,
  workspaceId: string,
  userId: string,
  connectionId: string,
): GatewayConnection {
  const { connection, overview } = seen(
    gateway,
    workspaceId,
    userId,
    connectionId,
  );
  const mine = connection.ownerMemberId === overview.selfMemberId;
  if (!overview.canManage && !mine) {
    throw new AppError("FORBIDDEN", "gateway:errors.forbidden");
  }
  return connection;
}

/** The connection with the status its adapter just wrote, not the older copy. */
function fresh(
  gateway: GatewayService,
  workspaceId: string,
  userId: string,
  connection: GatewayConnection,
): GatewayConnection {
  const current = gateway.getOverview(workspaceId, userId).connections;
  return current.find((one) => one.id === connection.id) ?? connection;
}

function workspaceOf(context: GatewayContext): string {
  return param(context, "workspaceId");
}

function list(
  gateway: GatewayService,
  context: GatewayContext,
  onlineMachines?: () => Set<string>,
) {
  return context.json(
    gateway.getOverview(
      workspaceOf(context),
      context.get("userId"),
      onlineMachines?.(),
    ),
  );
}

async function create(
  gateway: GatewayService,
  context: GatewayContext,
  input: CreateGatewayConnection,
) {
  const workspaceId = workspaceOf(context);
  const userId = context.get("userId");
  const created = gateway.createConnection(workspaceId, userId, input);
  if (!created.paused) await attempt(() => gateway.startConnection(created.id));
  return context.json(fresh(gateway, workspaceId, userId, created), 201);
}

// These settings are read at delivery time. Restarting would itself send announcements.
function adapterConfig({
  announceStart,
  announceStop,
  streaming,
  toolNotices,
  ...config
}: GatewayConnection["config"]) {
  return config;
}

async function update(
  gateway: GatewayService,
  context: GatewayContext,
  input: UpdateGatewayConnection,
) {
  const workspaceId = workspaceOf(context);
  const userId = context.get("userId");
  const id = param(context, "id");
  // Read before the change: an unpause or a new secret needs a fresh adapter.
  const before = seen(gateway, workspaceId, userId, id).connection;
  const updated = gateway.updateConnection(workspaceId, userId, id, input);
  const restarted =
    !updated.paused &&
    (before.paused ||
      input.secrets !== undefined ||
      !isDeepStrictEqual(
        adapterConfig(before.config),
        adapterConfig(updated.config),
      ));
  if (restarted) await attempt(() => gateway.reconnectConnection(id));
  return context.json(fresh(gateway, workspaceId, userId, updated));
}

async function remove(gateway: GatewayService, context: GatewayContext) {
  await gateway.deleteConnection(
    workspaceOf(context),
    context.get("userId"),
    param(context, "id"),
  );
  return context.json({ ok: true });
}

/** Only a workspace manager or the connection's own owner may restart it. */
async function reconnect(gateway: GatewayService, context: GatewayContext) {
  const connection = manageable(
    gateway,
    workspaceOf(context),
    context.get("userId"),
    param(context, "id"),
  );
  await attempt(() => gateway.reconnectConnection(connection.id));
  return context.json({ ok: true });
}

function whatsappAuth(gateway: GatewayService, context: GatewayContext) {
  const connection = manageable(
    gateway,
    workspaceOf(context),
    context.get("userId"),
    param(context, "id"),
  );
  return context.json(
    gateway.whatsappAuthOf(connection.id) ?? { phase: "idle" },
  );
}

function pair(gateway: GatewayService, context: GatewayContext) {
  return context.json(
    gateway.createPairingCode(
      workspaceOf(context),
      context.get("userId"),
      param(context, "id"),
    ),
    201,
  );
}

function unlink(gateway: GatewayService, context: GatewayContext) {
  gateway.unlinkMember(
    workspaceOf(context),
    context.get("userId"),
    param(context, "id"),
    param(context, "memberId"),
  );
  return context.json({ ok: true });
}

function preference(
  gateway: GatewayService,
  context: GatewayContext,
  input: GatewayPreferenceInput,
) {
  gateway.setPreference(
    workspaceOf(context),
    context.get("userId"),
    input.connectionId,
  );
  return context.json({ ok: true });
}

/** The workspace's Gateway: its connections, pairing codes and preference. */
export function gatewayRoutes(
  gateway: GatewayService,
  onlineMachines?: () => Set<string>,
) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:workspaceId/gateway", (context) =>
      list(gateway, context, onlineMachines),
    )
    .post(
      "/workspaces/:workspaceId/gateway/connections",
      jsonBody(createGatewayConnectionSchema),
      (context) => create(gateway, context, context.req.valid("json")),
    )
    .patch(
      "/workspaces/:workspaceId/gateway/connections/:id",
      jsonBody(updateGatewayConnectionSchema),
      (context) => update(gateway, context, context.req.valid("json")),
    )
    .delete("/workspaces/:workspaceId/gateway/connections/:id", (context) =>
      remove(gateway, context),
    )
    .post(
      "/workspaces/:workspaceId/gateway/connections/:id/reconnect",
      (context) => reconnect(gateway, context),
    )
    .get(
      "/workspaces/:workspaceId/gateway/connections/:id/whatsapp-auth",
      (context) => whatsappAuth(gateway, context),
    )
    .post(
      "/workspaces/:workspaceId/gateway/connections/:id/guests",
      async (context) =>
        context.json(
          await gateway.inviteGuest(
            workspaceOf(context),
            context.get("userId"),
            param(context, "id"),
          ),
          201,
        ),
    )
    .delete(
      "/workspaces/:workspaceId/gateway/connections/:id/guests/:guestId",
      (context) => {
        gateway.revokeGuest(
          workspaceOf(context),
          context.get("userId"),
          param(context, "id"),
          param(context, "guestId"),
        );
        return context.json({ ok: true });
      },
    )
    .post("/workspaces/:workspaceId/gateway/connections/:id/pair", (context) =>
      pair(gateway, context),
    )
    .delete(
      "/workspaces/:workspaceId/gateway/connections/:id/links/:memberId",
      (context) => unlink(gateway, context),
    )
    .put(
      "/workspaces/:workspaceId/gateway/preference",
      jsonBody(gatewayPreferenceInputSchema),
      (context) => preference(gateway, context, context.req.valid("json")),
    );
}
