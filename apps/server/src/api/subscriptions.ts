import { mkdir, rm } from "node:fs/promises";
import {
  type ConnectClaude,
  connectClaudeSchema,
  providerSchema,
} from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { ClaudeAccess } from "../providers/claude/access.ts";
import { freeProviderName } from "../providers/lend.ts";
import { subscriptionDir } from "../providers/subscriptions.ts";
import { requireRight } from "../roles/role-guard.ts";
import type { createVault } from "../vault/vault.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Vault = ReturnType<typeof createVault>;
type SubscriptionContext = Context<SessionEnv>;

function requiredParam(context: SubscriptionContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

async function connectClaude(
  db: Database,
  vault: Vault,
  dataDir: string,
  claude: ClaudeAccess,
  context: SubscriptionContext,
  input: ConnectClaude,
) {
  const workspaceId = requiredParam(context, "ws");
  requireRight(db, context.var.userId, workspaceId, "workspace");
  const duplicate = db
    .select({ id: provider.id })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        eq(provider.preset, "claude"),
        isNull(provider.lentFromId),
      ),
    )
    .get();
  if (duplicate) {
    throw new AppError("PROVIDER_EXISTS", "api:errors.claudeExists");
  }
  const id = newId();
  const configDir = subscriptionDir(dataDir, id);
  await mkdir(configDir, { recursive: true, mode: 0o700 });
  try {
    await claude.verify({ configDir, token: input.token });
  } catch (cause) {
    await rm(configDir, { recursive: true, force: true });
    throw cause;
  }
  const secretName = `provider_${id.replaceAll("-", "")}`;
  const apiKeyRef = vault.set(workspaceId, secretName, input.token);
  const name = freeProviderName(db, workspaceId, "claude");
  try {
    db.insert(provider)
      .values({
        id,
        workspaceId,
        preset: "claude",
        name,
        baseUrl: "",
        apiKeyRef,
      })
      .run();
  } catch (cause) {
    vault.remove(workspaceId, secretName);
    await rm(configDir, { recursive: true, force: true });
    throw cause;
  }
  const created = providerSchema.parse({
    id,
    preset: "claude",
    name,
    baseUrl: "",
    apiKeyRef,
  });
  return context.json(created, 201);
}

export function subscriptionRoutes(
  db: Database,
  vault: Vault,
  dataDir: string,
  claude: ClaudeAccess,
): Hono<SessionEnv> {
  return new Hono<SessionEnv>().post(
    "/workspaces/:ws/subscriptions/claude",
    jsonBody(connectClaudeSchema),
    (context) =>
      connectClaude(
        db,
        vault,
        dataDir,
        claude,
        context,
        context.req.valid("json"),
      ),
  );
}
