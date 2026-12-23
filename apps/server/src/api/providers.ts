import { rm } from "node:fs/promises";
import {
  apiKeyPresetSchema,
  type CreateProvider,
  createProviderSchema,
  providerModelsSchema,
  providerSchema,
  providerTestSchema,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { accountFor, type ProviderRow } from "../providers/account.ts";
import type { ClaudeAccess } from "../providers/claude/access.ts";
import { listCodexModels } from "../providers/codex/account.ts";
import type { CodexPool } from "../providers/codex/pool.ts";
import { withCodex } from "../providers/codex/with-codex.ts";
import { freeProviderName } from "../providers/lend.ts";
import { checkApiKey, listModels } from "../providers/list-models.ts";
import { opencodeOf } from "../providers/opencode/cli.ts";
import { apiKeyRefOf, resolveBaseUrl } from "../providers/presets.ts";
import { subscriptionDir } from "../providers/subscriptions.ts";
import { requireRight } from "../roles/role-guard.ts";
import { parseVaultRef } from "../vault/refs.ts";
import type { createVault } from "../vault/vault.ts";
import { lentRoutes, publicProvider } from "./provider-loans.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Vault = ReturnType<typeof createVault>;
type ProviderContext = Context<SessionEnv>;

function requiredParam(context: ProviderContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function findProvider(db: Database, id: string): ProviderRow {
  const row = db.select().from(provider).where(eq(provider.id, id)).get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.providerNotFound");
  return row;
}

/** A provider readable by the user: outsiders get the same NOT_FOUND. */
export function ownedProvider(
  db: Database,
  userId: string,
  id: string,
): ProviderRow {
  const row = findProvider(db, id);
  requireMember(db, userId, row.workspaceId);
  return row;
}

async function providerModels(
  vault: Vault,
  dataDir: string,
  claude: ClaudeAccess,
  codex: CodexPool | undefined,
  row: ProviderRow,
): Promise<string[]> {
  if (row.preset === "chatgpt")
    return withCodex(codex, row.id, listCodexModels);
  if (row.preset === "opencode-free") return opencodeOf(dataDir).models();
  if (row.preset === "claude") {
    const token = vault.resolve(row.workspaceId, apiKeyRefOf(row));
    return claude.models({
      configDir: subscriptionDir(dataDir, row.id),
      token,
    });
  }
  const apiKey = vault.resolve(row.workspaceId, apiKeyRefOf(row));
  const preset = apiKeyPresetSchema.parse(row.preset);
  return listModels({ preset, baseUrl: row.baseUrl, apiKey });
}

function listProviders(db: Database, context: ProviderContext) {
  const workspaceId = requiredParam(context, "ws");
  requireMember(db, context.var.userId, workspaceId);
  const rows = db
    .select()
    .from(provider)
    .where(eq(provider.workspaceId, workspaceId))
    .orderBy(asc(provider.name))
    .all();
  const { userId } = context.var;
  return context.json(rows.map((row) => publicProvider(db, userId, row)));
}

async function createProvider(
  db: Database,
  vault: Vault,
  context: ProviderContext,
  input: CreateProvider,
) {
  const workspaceId = requiredParam(context, "ws");
  requireRight(db, context.var.userId, workspaceId, "workspace");
  const name = input.name ?? freeProviderName(db, workspaceId, input.preset);
  const duplicate = db
    .select({ id: provider.id })
    .from(provider)
    .where(and(eq(provider.workspaceId, workspaceId), eq(provider.name, name)))
    .get();
  if (duplicate) {
    throw new AppError("PROVIDER_EXISTS", "api:errors.providerExists");
  }
  const baseUrl = resolveBaseUrl(input.preset, input.baseUrl);
  await checkApiKey({
    preset: input.preset,
    baseUrl,
    apiKey: input.apiKey,
  });
  const id = newId();
  const secretName = `provider_${id.replaceAll("-", "")}`;
  const apiKeyRef = vault.set(workspaceId, secretName, input.apiKey);
  try {
    db.insert(provider)
      .values({
        id,
        workspaceId,
        preset: input.preset,
        name,
        baseUrl,
        apiKeyRef,
      })
      .run();
  } catch (cause) {
    vault.remove(workspaceId, secretName);
    throw cause;
  }
  const created = providerSchema.parse({
    id,
    preset: input.preset,
    name,
    baseUrl,
    apiKeyRef,
  });
  return context.json(created, 201);
}

async function deleteProvider(
  db: Database,
  vault: Vault,
  dataDir: string,
  codex: CodexPool | undefined,
  context: ProviderContext,
) {
  const workspaceId = requiredParam(context, "ws");
  requireRight(db, context.var.userId, workspaceId, "workspace");
  const row = db
    .select()
    .from(provider)
    .where(
      and(
        eq(provider.id, requiredParam(context, "id")),
        eq(provider.workspaceId, workspaceId),
      ),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.providerNotFound");
  if (row.apiKeyRef) vault.remove(workspaceId, parseVaultRef(row.apiKeyRef));
  db.delete(provider).where(eq(provider.id, row.id)).run();
  if (row.preset === "chatgpt" || row.preset === "claude") {
    await codex?.stop(row.id);
    await rm(subscriptionDir(dataDir, row.id), {
      recursive: true,
      force: true,
    });
  }
  return context.body(null, 204);
}

async function testProvider(
  db: Database,
  vault: Vault,
  dataDir: string,
  claude: ClaudeAccess,
  codex: CodexPool | undefined,
  context: ProviderContext,
) {
  const row = ownedProvider(
    db,
    context.var.userId,
    requiredParam(context, "id"),
  );
  const account = accountFor(db, row, context.var.userId);
  const models = await providerModels(vault, dataDir, claude, codex, account);
  return context.json(providerTestSchema.parse({ ok: true, models }));
}

async function listProviderModels(
  db: Database,
  vault: Vault,
  dataDir: string,
  claude: ClaudeAccess,
  codex: CodexPool | undefined,
  context: ProviderContext,
) {
  const row = ownedProvider(
    db,
    context.var.userId,
    requiredParam(context, "id"),
  );
  const account = accountFor(db, row, context.var.userId);
  const models = await providerModels(vault, dataDir, claude, codex, account);
  return context.json(providerModelsSchema.parse({ models }));
}

export function providerRoutes(
  db: Database,
  vault: Vault,
  dataDir: string,
  claude: ClaudeAccess,
  codex?: CodexPool,
) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/providers", (context) => listProviders(db, context))
    .post(
      "/workspaces/:ws/providers",
      jsonBody(createProviderSchema),
      (context) =>
        createProvider(db, vault, context, context.req.valid("json")),
    )
    .route("/", lentRoutes(db))
    .delete("/workspaces/:ws/providers/:id", (context) =>
      deleteProvider(db, vault, dataDir, codex, context),
    )
    .post("/providers/:id/test", (context) =>
      testProvider(db, vault, dataDir, claude, codex, context),
    )
    .get("/providers/:id/models", (context) =>
      listProviderModels(db, vault, dataDir, claude, codex, context),
    );
}
