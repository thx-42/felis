import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { sensor } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { maxExternalChars } from "../proactive/quarantine.ts";
import { sensorListeners } from "../proactive/sensor-listeners.ts";
import type { WorkflowService } from "../proactive/workflows.ts";
import type { createVault } from "../vault/vault.ts";
import { createWebhookGuard, type WebhookLimits } from "./webhook-guard.ts";

type Vault = ReturnType<typeof createVault>;

/** The `Bearer` value, or nothing at all. */
function bearer(context: Context): string | undefined {
  const header = context.req.header("authorization");
  const match = header ? /^Bearer (.+)$/i.exec(header) : null;
  return match?.[1];
}

/** An optional delivery id a sender repeats to ask for idempotency. */
function deliveryKey(context: Context): string | undefined {
  const value =
    context.req.header("x-felis-delivery") ??
    context.req.header("idempotency-key");
  const trimmed = value?.trim().slice(0, 200);
  return trimmed ? trimmed : undefined;
}

/** Compares without telling where they differ; lengths are checked first. */
function sameSecret(given: string, expected: string): boolean {
  const left = Buffer.from(given, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The most a webhook may send (D-081). */
export const maxWebhookBytes = 256 * 1024;

function errorCode(error: unknown): string {
  return error instanceof AppError ? error.code : "INTERNAL";
}

/** Records a run per listener, and starts it; one that fails holds no other. */
function launchListeners(
  workflows: WorkflowService,
  workspaceId: string,
  listeners: ReturnType<typeof sensorListeners>,
  body: string,
  logger: Pick<Logger, "error"> | undefined,
): number {
  let launched = 0;
  for (const listener of listeners) {
    try {
      const start = workflows.begin({
        workspaceId,
        workflowId: listener.workflowId,
        nodeId: listener.nodeId,
        output: { body },
      });
      start();
      launched += 1;
    } catch (error) {
      logger?.error(
        { code: errorCode(error) },
        "webhook workflow launch failed",
      );
    }
  }
  return launched;
}

async function receive(
  db: Database,
  vault: Vault,
  workflows: WorkflowService,
  logger: Pick<Logger, "error"> | undefined,
  guard: ReturnType<typeof createWebhookGuard>,
  context: Context,
) {
  const id = context.req.param("id");
  const row = id
    ? db.select().from(sensor).where(eq(sensor.id, id)).get()
    : undefined;
  if (!id || !row || row.config.kind !== "webhook") {
    throw new AppError("NOT_FOUND", "api:errors.notFound");
  }

  const given = bearer(context);
  const expected = vault.resolve(row.workspaceId, row.config.secret);
  if (!given || !sameSecret(given, expected)) {
    throw new AppError(
      "WEBHOOK_UNAUTHORIZED",
      "api:errors.webhookUnauthorized",
    );
  }

  const body = await context.req.text();
  if (body.length > maxExternalChars) {
    throw new AppError("WEBHOOK_TOO_LARGE", "api:errors.webhookTooLarge");
  }

  // Once the body is here: a delivery cut on the way may be sent again.
  const admission = guard.admit(row.id, deliveryKey(context), Date.now());
  if (admission === "limited") {
    throw new AppError("WEBHOOK_RATE_LIMITED", "api:errors.webhookRateLimited");
  }
  if (admission === "duplicate") return context.json({ launched: 0 }, 202);

  const listeners = sensorListeners(db, row.workspaceId, "webhook", row.id);
  const launched = launchListeners(
    workflows,
    row.workspaceId,
    listeners,
    body,
    logger,
  );
  return context.json({ launched }, 202);
}

/**
 * Public hooks, outside /api and without a session: the bearer secret is the
 * only credential. Unknown sensors answer 404, a wrong secret 401, nothing more.
 */
export function hookRoutes(
  db: Database,
  vault: Vault,
  workflows: WorkflowService,
  logger?: Pick<Logger, "error">,
  limits?: WebhookLimits,
) {
  const guard = createWebhookGuard(limits);
  // Refused before it is read whole: a sender cannot fill the memory.
  const limit = bodyLimit({
    maxSize: maxWebhookBytes,
    onError: () => {
      throw new AppError("WEBHOOK_TOO_LARGE", "api:errors.webhookTooLarge");
    },
  });
  return new Hono().post("/hooks/:id", limit, (context) =>
    receive(db, vault, workflows, logger, guard, context),
  );
}
