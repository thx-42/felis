import { and, eq, gte } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, member, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { totals } from "../runs/stats.ts";
import { aiSettingsOf } from "./ai-settings.ts";
import { monthStart } from "./token-cap.ts";

/** The tokens an agent used since the month began, wherever it sat. */
export function agentMonthTokens(
  db: Database,
  agentId: string,
  now: Date,
): number {
  const rows = db
    .select({ usageJson: run.usageJson })
    .from(run)
    .innerJoin(member, eq(member.id, run.agentMemberId))
    .where(
      and(eq(member.agentId, agentId), gte(run.startedAt, monthStart(now))),
    )
    .all();
  const { inputTokens, outputTokens } = totals(rows);
  return inputTokens + outputTokens;
}

/**
 * At the cap its space gave it, an agent starts no new turn. As for an
 * account's cap (D-138), a turn already going on is never cut.
 */
export function requireAgentAllowed(
  db: Database,
  runId: string,
  agentMemberId: string,
  now = new Date(),
): void {
  const row = db
    .select({ agentId: agent.id, home: agent.workspaceId })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, agentMemberId))
    .get();
  const cap = row && aiSettingsOf(db, row.home).agentCaps[row.agentId];
  if (!row || cap === undefined) return;
  const started = db
    .select({ providerId: run.providerId })
    .from(run)
    .where(eq(run.id, runId))
    .get();
  if (started?.providerId !== "") return;
  if (agentMonthTokens(db, row.agentId, now) < cap) return;
  throw new AppError("AGENT_TOKEN_CAP", "runs:errors.agentCap", {
    params: { cap: String(cap) },
  });
}
