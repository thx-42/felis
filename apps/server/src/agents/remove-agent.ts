import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { RunService } from "../runs/service.ts";
import { readAgentFile } from "./agent-store.ts";
import { recordChange } from "./chief-changes.ts";
import { loadAgentToChange } from "./create-agent.ts";

/** What the agent has under way, in every workspace it sits in. */
function openRuns(db: Database, agentId: string): string[] {
  return db
    .select({ id: run.id })
    .from(run)
    .innerJoin(member, eq(member.id, run.agentMemberId))
    .where(
      and(
        eq(member.agentId, agentId),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .all()
    .map((row) => row.id);
}

/**
 * A human deletes an agent: it is retired, as when its chief does it, and what
 * it was doing stops. The change is in the history, where it is undone (D-240).
 */
export async function removeAgent(
  where: { db: Database; dataDir: string; runs: RunService },
  userId: string,
  agentId: string,
): Promise<void> {
  const { db, dataDir, runs } = where;
  const row = loadAgentToChange(db, userId, agentId);
  const author = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.workspaceId, row.workspaceId), eq(member.userId, userId)),
    )
    .get();
  if (!author) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  await recordChange(
    { db, dataDir, workspaceId: row.workspaceId },
    {
      chiefMemberId: author.id,
      kind: "retire",
      agentId: row.id,
      before: await readAgentFile(row.filePath),
      waits: false,
    },
  );
  // Retired first: nothing starts again behind the runs being stopped.
  for (const id of openRuns(db, row.id)) await runs.dismiss(id);
}
