import { agentChangesSchema } from "@felis/shared";
import { and, desc, eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { parseAgentFile } from "../agents/agent-file.ts";
import { decideChange, undoChange } from "../agents/chief-changes.ts";
import { ownerOfAgent } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { agentChange } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { assertMayChangeAgent, requireRight } from "../roles/role-guard.ts";
import type { createVault } from "../vault/vault.ts";
import { agentCardRoutes } from "./agent-card.ts";
import { requireMember, type SessionEnv } from "./session.ts";

type Row = typeof agentChange.$inferSelect;

function textOf(md: string | null) {
  if (md === null) return null;
  const { header, body } = parseAgentFile(md);
  return {
    name: header.name,
    description: header.description ?? "",
    body: body.trim(),
  };
}

function view(db: Database, row: Row, userId: string) {
  const { header } = parseAgentFile(row.after ?? row.before ?? "");
  const owner = row.agentId === null ? null : ownerOfAgent(db, row.agentId);
  // What a personal agent is told is for its owner alone.
  const shown = row.kind === "update" && (owner === null || owner === userId);
  return {
    personal: owner !== null,
    before: shown ? textOf(row.before) : null,
    after: shown ? textOf(row.after) : null,
    id: row.id,
    kind: row.kind,
    status: row.status,
    chiefMemberId: row.chiefMemberId,
    handle: header.handle,
    name: header.name,
    agentId: row.agentId,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  };
}

function param(context: Context<SessionEnv>, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function where(db: Database, dataDir: string, context: Context<SessionEnv>) {
  const workspaceId = param(context, "ws");
  const memberId = requireMember(db, context.var.userId, workspaceId).id;
  return { scope: { db, dataDir, workspaceId }, memberId };
}

/**
 * A personal change is answered by its owner alone; a workspace change needs
 * the agents right and, once its agent exists, the right to change that agent.
 */
function authorizeChange(
  db: Database,
  input: { workspaceId: string; userId: string; changeId: string },
) {
  const row = db
    .select()
    .from(agentChange)
    .where(
      and(
        eq(agentChange.id, input.changeId),
        eq(agentChange.workspaceId, input.workspaceId),
      ),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "agents:errors.changeNotFound");
  const owner = row.agentId ? ownerOfAgent(db, row.agentId) : null;
  if (owner !== null) {
    if (owner !== input.userId) {
      throw new AppError("FORBIDDEN", "agents:errors.ownerOnly");
    }
    return;
  }
  requireRight(db, input.userId, input.workspaceId, "agents");
  if (row.agentId) assertMayChangeAgent(db, input.userId, row.agentId);
}

/** The org chart's history: what chiefs did or ask, and the human's answers. */
export function agentChangeRoutes(
  db: Database,
  vault: ReturnType<typeof createVault>,
  dataDir: string,
) {
  return new Hono<SessionEnv>()
    .route("/", agentCardRoutes({ db, vault, dataDir }))
    .get("/workspaces/:ws/agent-changes", (context) => {
      const { scope } = where(db, dataDir, context);
      const rows = db
        .select()
        .from(agentChange)
        .where(eq(agentChange.workspaceId, scope.workspaceId))
        .orderBy(desc(agentChange.createdAt))
        .limit(100)
        .all();
      return context.json(
        agentChangesSchema.parse({
          changes: rows.map((row) => view(db, row, context.var.userId)),
        }),
      );
    })
    .post("/workspaces/:ws/agent-changes/:id/:answer", async (context) => {
      const { scope, memberId } = where(db, dataDir, context);
      const changeId = param(context, "id");
      const answer = param(context, "answer");
      authorizeChange(db, {
        workspaceId: scope.workspaceId,
        userId: context.var.userId,
        changeId,
      });
      if (answer === "undo") await undoChange(scope, { changeId, memberId });
      else if (answer === "accept" || answer === "decline") {
        await decideChange(scope, {
          changeId,
          memberId,
          accepted: answer === "accept",
        });
      } else throw new AppError("NOT_FOUND", "api:errors.notFound");
      return context.body(null, 204);
    });
}
