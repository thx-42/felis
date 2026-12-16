import {
  type CreateWebSearchKey,
  createWebSearchKeySchema,
  hasRight,
  type WebSearchKey,
  type WebSearchProvider,
  webSearchKeySchema,
  webSearchKeysSchema,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { webSearchKey } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { requireRight } from "../roles/role-guard.ts";
import { parseVaultRef } from "../vault/refs.ts";
import type { createVault } from "../vault/vault.ts";
import { searchEndpoints, searchWith } from "../web/search-providers.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Vault = ReturnType<typeof createVault>;

/** Tries a key with one real search; tests replace it. */
export type WebSearchKeyCheck = (
  provider: WebSearchProvider,
  key: string,
) => Promise<void>;

const realCheck: WebSearchKeyCheck = async (provider, key) => {
  await searchWith(provider, searchEndpoints, {
    query: "felis",
    key,
    signal: AbortSignal.timeout(25_000),
  });
};

function workspaceOf(context: Context<SessionEnv>): string {
  const workspaceId = context.req.param("ws");
  if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return workspaceId;
}

function toKey(row: typeof webSearchKey.$inferSelect): WebSearchKey {
  return {
    id: row.id,
    provider: row.provider,
    createdAt: row.createdAt.getTime(),
  };
}

type KeyDeps = { db: Database; vault: Vault; check: WebSearchKeyCheck };

const providerNames: Record<WebSearchProvider, string> = {
  exa: "Exa",
  tavily: "Tavily",
  firecrawl: "Firecrawl",
  parallel: "Parallel",
  tinyfish: "TinyFish",
};

function isUniqueConstraint(error: unknown): boolean {
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 3 && typeof current === "object" && current !== null;
    depth += 1
  ) {
    if ("code" in current && current.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return true;
    }
    if (!("cause" in current)) return false;
    current = current.cause;
  }
  return false;
}

/** Keeps a key the service accepts, its value in the workspace's vault. */
async function addKey(
  { db, vault, check }: KeyDeps,
  workspaceId: string,
  input: CreateWebSearchKey,
) {
  const taken = db
    .select({ id: webSearchKey.id })
    .from(webSearchKey)
    .where(
      and(
        eq(webSearchKey.workspaceId, workspaceId),
        eq(webSearchKey.provider, input.provider),
      ),
    )
    .get();
  if (taken) {
    throw new AppError(
      "WEB_SEARCH_KEY_EXISTS",
      "api:errors.webSearchKeyExists",
    );
  }
  try {
    await check(input.provider, input.apiKey);
  } catch (cause) {
    // The cause may carry the key: only the provider is said.
    throw new AppError(
      "WEB_SEARCH_KEY_INVALID",
      "api:errors.webSearchKeyInvalid",
      {
        params: { provider: providerNames[input.provider] },
        cause: cause instanceof AppError ? cause : undefined,
      },
    );
  }
  const id = newId();
  const secretName = `web_search_${id.replaceAll("-", "")}`;
  const apiKeyRef = vault.set(workspaceId, secretName, input.apiKey);
  const row = {
    id,
    workspaceId,
    provider: input.provider,
    apiKeyRef,
    createdAt: new Date(),
  };
  try {
    db.insert(webSearchKey).values(row).run();
  } catch (cause) {
    vault.remove(workspaceId, secretName);
    if (isUniqueConstraint(cause)) {
      throw new AppError(
        "WEB_SEARCH_KEY_EXISTS",
        "api:errors.webSearchKeyExists",
      );
    }
    throw cause;
  }
  return row;
}

/** The workspace's search keys (D-275): settings rights to change them. */
export function webSearchRoutes(
  db: Database,
  vault: Vault,
  check: WebSearchKeyCheck = realCheck,
) {
  const base = "/workspaces/:ws/web-search/keys";
  return new Hono<SessionEnv>()
    .get(base, (context) => {
      const workspaceId = workspaceOf(context);
      const found = requireMember(db, context.var.userId, workspaceId);
      const canEdit =
        found.role === "owner" ||
        hasRight(readRoleBook(db, workspaceId), found.id, "workspace");
      const rows = db
        .select()
        .from(webSearchKey)
        .where(eq(webSearchKey.workspaceId, workspaceId))
        .orderBy(asc(webSearchKey.createdAt))
        .all();
      return context.json(
        webSearchKeysSchema.parse({ keys: rows.map(toKey), canEdit }),
      );
    })
    .post(base, jsonBody(createWebSearchKeySchema), async (context) => {
      const workspaceId = workspaceOf(context);
      requireRight(db, context.var.userId, workspaceId, "workspace");
      const input = context.req.valid("json");
      const row = await addKey({ db, vault, check }, workspaceId, input);
      return context.json(webSearchKeySchema.parse(toKey(row)), 201);
    })
    .delete(`${base}/:id`, (context) => {
      const workspaceId = workspaceOf(context);
      requireRight(db, context.var.userId, workspaceId, "workspace");
      const where = and(
        eq(webSearchKey.id, context.req.param("id")),
        eq(webSearchKey.workspaceId, workspaceId),
      );
      const row = db.select().from(webSearchKey).where(where).get();
      if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
      db.delete(webSearchKey).where(where).run();
      vault.remove(workspaceId, parseVaultRef(row.apiKeyRef));
      return context.body(null, 204);
    });
}
