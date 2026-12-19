import {
  type ImessageBridgeAck,
  type ImessageBridgeIncoming,
  imessageBridgeAckSchema,
  imessageBridgeIncomingSchema,
  imessageBridgeStatusSchema,
} from "@felis/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Database } from "../db/database.ts";
import { gatewayConnection, machine } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { imessageStatus } from "../gateway/imessage.ts";
import type { GatewayService } from "../gateway/types.ts";
import { maxWebhookBytes } from "./hooks.ts";
import { jsonBody } from "./validate.ts";
import { createWebhookGuard } from "./webhook-guard.ts";

export type GatewayPublicDeps = {
  db: Database;
  gateway: GatewayService;
  /** Which machine a spawner's token belongs to (D-174). */
  machineOfToken?: ((token: string) => string | undefined) | undefined;
};

function connectionId(context: Context): string {
  const id = context.req.param("id");
  if (!id) throw new AppError("NOT_FOUND", "gateway:errors.connectionNotFound");
  return id;
}

/** The `Bearer` value of a bridge request, or nothing at all. */
function bearer(context: Context): string | undefined {
  const header = context.req.header("authorization");
  return header ? /^Bearer (.+)$/i.exec(header)?.[1] : undefined;
}

/**
 * A Mac's token must name the connection's own machine: another machine's
 * token, or a connection that is not iMessage, gets the same refusal.
 */
function assertBridge(deps: GatewayPublicDeps, context: Context): void {
  const token = bearer(context);
  const machineId = token ? deps.machineOfToken?.(token) : undefined;
  if (!machineId) {
    throw new AppError("UNAUTHORIZED", "gateway:errors.bridgeAuthFailed");
  }
  const row = deps.db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, connectionId(context)))
    .get();
  if (row?.network !== "imessage" || row.configJson.machineId !== machineId) {
    throw new AppError("FORBIDDEN", "gateway:errors.bridgeAuthFailed");
  }
  const ownedMachine = deps.db
    .select({ id: machine.id })
    .from(machine)
    .where(
      and(
        eq(machine.id, machineId),
        or(
          isNull(machine.workspaceId),
          eq(machine.workspaceId, row.workspaceId),
        ),
      ),
    )
    .get();
  if (!ownedMachine) {
    throw new AppError("FORBIDDEN", "gateway:errors.bridgeAuthFailed");
  }
}

/** The iMessage connections a Mac has to bridge: its own, not paused. */
function bridgeConnectionIds(deps: GatewayPublicDeps, context: Context) {
  const token = bearer(context);
  const machineId = token ? deps.machineOfToken?.(token) : undefined;
  if (!machineId) {
    throw new AppError("UNAUTHORIZED", "gateway:errors.bridgeAuthFailed");
  }
  return deps.db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.network, "imessage"))
    .all()
    .filter((row) => row.configJson.machineId === machineId && !row.paused)
    .map((row) => row.id);
}

async function incoming(
  deps: GatewayPublicDeps,
  context: Context,
  input: ImessageBridgeIncoming,
) {
  await deps.gateway.handleImessageIncoming(connectionId(context), input);
  return context.json({ ok: true });
}

function ack(
  deps: GatewayPublicDeps,
  context: Context,
  input: ImessageBridgeAck,
) {
  deps.gateway.ackImessageOutbox(connectionId(context), input);
  return context.json({ ok: true });
}

/**
 * Public Gateway routes, mounted before the session check: a WhatsApp webhook
 * proves itself by its own signature, the Mac bridge by its machine's token.
 */
export function gatewayPublicRoutes(deps: GatewayPublicDeps) {
  const routes = new Hono();
  const guard = createWebhookGuard();
  const limit = bodyLimit({
    maxSize: maxWebhookBytes,
    onError: () => {
      throw new AppError("WEBHOOK_TOO_LARGE", "api:errors.webhookTooLarge");
    },
  });
  // Checked before a body is read, so a stranger learns nothing about it.
  routes.use("/gateway/imessage/:id/*", async (context, next) => {
    assertBridge(deps, context);
    await next();
  });
  routes.use("/gateway/imessage/:id/*", limit);
  routes.use("/gateway/whatsapp/:id", limit, async (context, next) => {
    if (
      guard.admit(connectionId(context), undefined, Date.now()) === "limited"
    ) {
      throw new AppError(
        "WEBHOOK_RATE_LIMITED",
        "api:errors.webhookRateLimited",
      );
    }
    await next();
  });
  return routes
    .get("/gateway/imessage", (context) =>
      context.json(bridgeConnectionIds(deps, context)),
    )
    .get("/gateway/whatsapp/:id", (context) =>
      deps.gateway.handleWebhook(connectionId(context), context.req.raw),
    )
    .post("/gateway/whatsapp/:id", (context) =>
      deps.gateway.handleWebhook(connectionId(context), context.req.raw),
    )
    .post(
      "/gateway/imessage/:id/incoming",
      jsonBody(imessageBridgeIncomingSchema),
      (context) => incoming(deps, context, context.req.valid("json")),
    )
    .get("/gateway/imessage/:id/outbox", (context) =>
      context.json(deps.gateway.pollImessageOutbox(connectionId(context))),
    )
    .post(
      "/gateway/imessage/:id/status",
      jsonBody(imessageBridgeStatusSchema),
      (context) => {
        imessageStatus(
          deps.db,
          connectionId(context),
          context.req.valid("json"),
        );
        return context.json({ ok: true });
      },
    )
    .post(
      "/gateway/imessage/:id/ack",
      jsonBody(imessageBridgeAckSchema),
      (context) => ack(deps, context, context.req.valid("json")),
    );
}
