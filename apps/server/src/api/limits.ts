import {
  aiSettingsSchema,
  aiSettingsViewSchema,
  hasRight,
  providerLimitsSchema,
  providerUsageListSchema,
  usageRangeSchema,
  workspaceLimitsSchema,
  workspaceLimitsViewSchema,
} from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { agent, provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  setWorkspaceLimits,
  sharesOf,
  totalOf,
  workspaceLimitsOf,
} from "../projects/workspace-limits.ts";
import { agentMonthTokens } from "../providers/agent-cap.ts";
import { aiSettingsOf, saveAiSettings } from "../providers/ai-settings.ts";
import type { Pricing } from "../providers/pricing.ts";
import { spendView } from "../providers/spend.ts";
import { providerUsage, setProviderLimits } from "../providers/token-cap.ts";
import { usageReport } from "../providers/usage-report.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { requireRight } from "../roles/role-guard.ts";
import { forgetFull } from "../runs/relay.ts";
import { codeSettingsRoutes } from "./code-settings.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type LimitsContext = Context<SessionEnv>;

/** The route's workspace, and whether the reader may change its limits. */
function membership(db: Database, context: LimitsContext) {
  const workspaceId = context.req.param("ws");
  if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const { id } = requireMember(db, context.var.userId, workspaceId);
  const book = readRoleBook(db, workspaceId);
  return { workspaceId, canEdit: hasRight(book, id, "workspace") };
}

function requireEditor(db: Database, context: LimitsContext): string {
  const { workspaceId } = membership(db, context);
  requireRight(db, context.var.userId, workspaceId, "workspace");
  return workspaceId;
}

function limitsView(db: Database, workspaceId: string, canEdit: boolean) {
  return workspaceLimitsViewSchema.parse({
    limits: workspaceLimitsOf(db, workspaceId),
    used: totalOf(sharesOf(db, workspaceId)),
    canEdit,
  });
}

function providerOf(db: Database, workspaceId: string, id: string) {
  const row = db
    .select()
    .from(provider)
    .where(and(eq(provider.id, id), eq(provider.workspaceId, workspaceId)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.providerNotFound");
  return row;
}

function usageList(db: Database, workspaceId: string, canEdit: boolean) {
  const now = new Date();
  const rows = db
    .select()
    .from(provider)
    .where(eq(provider.workspaceId, workspaceId))
    .orderBy(asc(provider.name))
    .all();
  return providerUsageListSchema.parse({
    providers: rows.map((row) => providerUsage(db, row, now)),
    canEdit,
  });
}

/** What the space decided of its accounts, and what its own agents used. */
function aiView(
  db: Database,
  workspaceId: string,
  canEdit: boolean,
  pricing: Pricing,
) {
  const now = new Date();
  const agents = db
    .select({ id: agent.id })
    .from(agent)
    .where(
      and(
        eq(agent.workspaceId, workspaceId),
        isNull(agent.ownerUserId),
        isNull(agent.retiredAt),
      ),
    )
    .all();
  return aiSettingsViewSchema.parse({
    settings: aiSettingsOf(db, workspaceId),
    ...spendView(db, workspaceId, pricing),
    usedByAgent: Object.fromEntries(
      agents.map(({ id }) => [id, agentMonthTokens(db, id, now)]),
    ),
    canEdit,
  });
}

/** A workspace's resource limits and its providers' monthly caps (D-138). */
export function limitRoutes(db: Database, pricing: Pricing) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/limits", (context) => {
      const { workspaceId, canEdit } = membership(db, context);
      return context.json(limitsView(db, workspaceId, canEdit));
    })
    .put(
      "/workspaces/:ws/limits",
      jsonBody(workspaceLimitsSchema),
      (context) => {
        const workspaceId = requireEditor(db, context);
        setWorkspaceLimits(db, workspaceId, context.req.valid("json"));
        return context.json(limitsView(db, workspaceId, true));
      },
    )
    .get("/workspaces/:ws/provider-usage", (context) => {
      const { workspaceId, canEdit } = membership(db, context);
      return context.json(usageList(db, workspaceId, canEdit));
    })
    .get("/workspaces/:ws/usage", (context) => {
      const { workspaceId } = membership(db, context);
      const range = usageRangeSchema.safeParse(context.req.query("range"));
      if (!range.success) {
        throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
      }
      return context.json(usageReport(db, workspaceId, range.data, pricing));
    })
    .get("/workspaces/:ws/ai-settings", (context) => {
      const { workspaceId, canEdit } = membership(db, context);
      return context.json(aiView(db, workspaceId, canEdit, pricing));
    })
    .put("/workspaces/:ws/ai-settings", jsonBody(aiSettingsSchema), (c) => {
      const workspaceId = requireEditor(db, c);
      saveAiSettings(db, workspaceId, c.req.valid("json"));
      forgetFull();
      return c.json(aiView(db, workspaceId, true, pricing));
    })
    .put(
      "/workspaces/:ws/providers/:id/limits",
      jsonBody(providerLimitsSchema),
      (context) => {
        const workspaceId = requireEditor(db, context);
        const row = providerOf(db, workspaceId, context.req.param("id"));
        setProviderLimits(db, row.id, context.req.valid("json"));
        return context.json(usageList(db, workspaceId, true));
      },
    )
    .route("/", codeSettingsRoutes(db));
}
