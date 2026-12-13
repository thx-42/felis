import {
  type AgentUsage,
  runUsageSchema,
  subscriptionPresetSchema,
  type ThreadStats,
  type TokenTotals,
} from "@felis/shared";
import { and, count, eq, gte } from "drizzle-orm";
import { readAgentFile } from "../agents/agent-store.ts";
import { loadAgentForUser } from "../agents/create-agent.ts";
import { threadMember } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  member,
  message,
  provider,
  run,
  thread,
  toolCall,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";

type RunRow = Pick<
  typeof run.$inferSelect,
  "usageJson" | "startedAt" | "endedAt"
>;

/** The tokens of a set of runs, as their usage recorded them. */
export function totals(rows: Pick<RunRow, "usageJson">[]): TokenTotals {
  const sum = { runs: rows.length, inputTokens: 0, outputTokens: 0 };
  for (const row of rows) {
    const usage = runUsageSchema.safeParse(row.usageJson ?? {});
    if (!usage.success) continue;
    sum.inputTokens += usage.data.inputTokens ?? 0;
    sum.outputTokens += usage.data.outputTokens ?? 0;
  }
  return sum;
}

export function workMs(rows: RunRow[]): number {
  return rows.reduce(
    (sum, row) =>
      row.endedAt ? sum + row.endedAt.getTime() - row.startedAt.getTime() : sum,
    0,
  );
}

/** `/stats`: the thread in figures, computed without any model (D-050). */
export function threadStats(
  db: Database,
  userId: string,
  threadId: string,
): ThreadStats {
  threadMember(db, userId, threadId);
  const topic = db.select().from(thread).where(eq(thread.id, threadId)).get();
  if (!topic) throw new AppError("NOT_FOUND", "runs:errors.threadNotFound");
  const authors = db
    .select({ agentId: member.agentId })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(eq(message.threadId, threadId))
    .all();
  const agentMessages = authors.filter((row) => row.agentId !== null).length;
  const runs = db.select().from(run).where(eq(run.threadId, threadId)).all();
  const calls = db
    .select({ n: count() })
    .from(toolCall)
    .where(eq(toolCall.threadId, threadId))
    .get();
  return {
    messages: authors.length,
    humanMessages: authors.length - agentMessages,
    agentMessages,
    totals: totals(runs),
    toolCalls: calls?.n ?? 0,
    workMs: workMs(runs),
    since: topic.createdAt.toISOString(),
  };
}

const dayMs = 24 * 60 * 60 * 1000;

/** `/usage`: what an agent consumed today and over seven days (D-050). */
export async function agentUsage(
  db: Database,
  userId: string,
  agentId: string,
  now = new Date(),
): Promise<AgentUsage> {
  const row = loadAgentForUser(db, userId, agentId);
  const { header } = await readAgentFile(row.filePath);
  const weekStart = new Date(now.getTime() - 7 * dayMs);
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const runs = db
    .select({
      usageJson: run.usageJson,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
    })
    .from(run)
    .innerJoin(member, eq(member.id, run.agentMemberId))
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(agent.id, row.id), gte(run.startedAt, weekStart)))
    .all();
  const source = db
    .select({ id: provider.id, preset: provider.preset })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, row.workspaceId),
        eq(provider.name, header.provider),
      ),
    )
    .get();
  return {
    providerId: source?.id ?? null,
    providerName: header.provider,
    subscription: subscriptionPresetSchema.safeParse(source?.preset).success,
    model: header.model,
    today: totals(runs.filter((r) => r.startedAt >= dayStart)),
    week: totals(runs),
  };
}
