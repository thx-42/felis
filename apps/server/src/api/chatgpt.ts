import {
  chatgptConnectionSchema,
  chatgptLoginSchema,
  type Locale,
  type SubscriptionStatus,
  subscriptionStatusSchema,
} from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { requestLocale } from "../i18n/request-locale.ts";
import { ownerOf, sourceOf } from "../providers/account.ts";
import { claudeQuotas } from "../providers/claude/quotas.ts";
import { logout, readAccount, readQuotas } from "../providers/codex/account.ts";
import type { CodexPool } from "../providers/codex/pool.ts";
import { withCodex } from "../providers/codex/with-codex.ts";
import { freeProviderName } from "../providers/lend.ts";
import { requireRight } from "../roles/role-guard.ts";
import { ownedProvider } from "./providers.ts";
import type { SessionEnv } from "./session.ts";

type ChatgptContext = Context<SessionEnv>;

function param(context: ChatgptContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function needPool(codex: CodexPool | undefined): CodexPool {
  if (!codex) {
    throw new AppError("NO_CODEX", "api:errors.codexUnavailable");
  }
  return codex;
}

/** Adds the ChatGPT subscription and starts its device-code login (D-041). */
async function connect(
  db: Database,
  codex: CodexPool | undefined,
  context: ChatgptContext,
) {
  const pool = needPool(codex);
  const workspaceId = param(context, "ws");
  requireRight(db, context.var.userId, workspaceId, "workspace");
  const taken = db
    .select({ id: provider.id })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        eq(provider.preset, "chatgpt"),
        isNull(provider.lentFromId),
      ),
    )
    .get();
  if (taken) {
    throw new AppError("PROVIDER_EXISTS", "api:errors.chatgptExists");
  }
  const id = newId();
  db.insert(provider)
    .values({
      id,
      workspaceId,
      preset: "chatgpt",
      name: freeProviderName(db, workspaceId, "chatgpt"),
      baseUrl: "",
      apiKeyRef: null,
    })
    .run();
  try {
    const login = await pool.login(id);
    return context.json(
      chatgptConnectionSchema.parse({ providerId: id, login }),
      201,
    );
  } catch (error) {
    db.delete(provider).where(eq(provider.id, id)).run();
    throw error;
  }
}

/** Where a subscription stands: login waiting, signed in with its quotas, or out. */
async function status(
  codex: CodexPool | undefined,
  row: { id: string; preset: string },
  locale: Locale,
) {
  if (row.preset === "opencode-free") {
    return {
      state: "connected",
      email: null,
      plan: null,
      quotas: null,
    } as const;
  }
  if (row.preset === "claude") {
    return {
      state: "connected",
      email: null,
      plan: null,
      quotas: claudeQuotas(row.id),
    } as const;
  }
  if (row.preset !== "chatgpt") {
    throw new AppError("NOT_A_SUBSCRIPTION", "api:errors.notASubscription");
  }
  const pool = needPool(codex);
  const login = pool.loginState(row.id);
  if (login?.state === "pending")
    return { state: "pending", login: login.login } as const;
  if (login?.state === "error")
    return {
      state: "error",
      message:
        login.message ?? translate(locale, "providers:errors.loginRefused"),
    } as const;
  return withCodex(pool, row.id, async (rpc): Promise<SubscriptionStatus> => {
    const account = await readAccount(rpc);
    if (!account) return { state: "disconnected" };
    const quotas = pool.quotas(row.id) ?? (await readQuotas(rpc));
    return { state: "connected", ...account, quotas };
  });
}

/** What a member other than the lender may know of a lent account. */
export function hideOwner(found: SubscriptionStatus, ownerOnly: boolean) {
  if (found.state === "pending") return { state: "disconnected" } as const;
  if (found.state !== "connected") return found;
  return {
    state: "connected",
    email: null,
    plan: null,
    quotas: ownerOnly ? null : found.quotas,
  } as const;
}

export function chatgptRoutes(db: Database, codex: CodexPool | undefined) {
  const owned = (context: ChatgptContext) =>
    ownedProvider(db, context.var.userId, param(context, "id"));
  // Only from the space it belongs to, by who may change its settings.
  const own = (context: ChatgptContext) => {
    const row = owned(context);
    if (row.lentFromId !== null) {
      throw new AppError("NOT_FOUND", "api:errors.providerNotFound");
    }
    requireRight(db, context.var.userId, row.workspaceId, "workspace");
    return row;
  };
  return new Hono<SessionEnv>()
    .post("/workspaces/:ws/subscriptions/chatgpt", (context) =>
      connect(db, codex, context),
    )
    .get("/providers/:id/subscription", async (context) => {
      const row = owned(context);
      const source = sourceOf(db, row);
      const found = await status(codex, source, requestLocale(context));
      // A lent account tells others nothing of its owner: no address, no
      // plan, no login code, and no usage if it is kept for the owner.
      const hidden =
        row.lentFromId !== null &&
        ownerOf(db, source)?.id !== context.var.userId;
      return context.json(
        subscriptionStatusSchema.parse(
          hidden ? hideOwner(found, row.ownerOnly) : found,
        ),
      );
    })
    .post("/providers/:id/subscription/login", async (context) => {
      const row = own(context);
      const login = await needPool(codex).login(row.id);
      return context.json(chatgptLoginSchema.parse(login));
    })
    .post("/providers/:id/subscription/logout", async (context) => {
      const row = own(context);
      await withCodex(codex, row.id, logout);
      return context.body(null, 204);
    });
}
