import type { WorkingAgent } from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { readableAgentFile } from "../agents/agent-store.ts";
import type { Database } from "../db/database.ts";
import { agent, member, run } from "../db/schema.ts";

const working = eq(run.status, "running");

/** Whether an agent is answering, anywhere. One that waits for a human is not. */
export function anyoneAtWork(db: Database): boolean {
  return (
    db.select({ id: run.id }).from(run).where(working).limit(1).get() !==
    undefined
  );
}

/** The agents at work: named in this person's workspaces, counted elsewhere. */
export async function agentsAtWork(
  db: Database,
  userId: string,
): Promise<{ named: WorkingAgent[]; others: number }> {
  const rows = db
    .selectDistinct({
      memberId: member.id,
      filePath: agent.filePath,
      workspaceId: member.workspaceId,
    })
    .from(run)
    .innerJoin(member, eq(member.id, run.agentMemberId))
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(working)
    .all();
  const mine = alias(member, "mine");
  const places = new Set(
    db
      .select({ id: mine.workspaceId })
      .from(mine)
      .where(
        and(
          eq(mine.userId, userId),
          inArray(
            mine.workspaceId,
            rows.map((row) => row.workspaceId),
          ),
        ),
      )
      .all()
      .map((row) => row.id),
  );
  const named = await Promise.all(
    rows
      .filter((row) => places.has(row.workspaceId))
      .map(async ({ memberId, filePath }) => {
        const file = await readableAgentFile(filePath);
        if (!file) return [];
        const { name, appearance } = file.header;
        return [{ memberId, name, appearance }];
      }),
  );
  const known = named.flat();
  return { named: known, others: rows.length - known.length };
}
