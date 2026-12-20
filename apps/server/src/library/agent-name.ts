import { eq } from "drizzle-orm";
import { readAgentFile } from "../agents/agent-store.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";

/** The reading agent's display name, from its member seat. */
export async function classifiedByName(
  db: Database,
  memberId: string | null,
): Promise<string | null> {
  if (memberId === null) return null;
  const row = db
    .select({ filePath: agent.filePath, handle: agent.handle })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, memberId))
    .get();
  if (!row) return null;
  try {
    return (await readAgentFile(row.filePath)).header.name;
  } catch (error) {
    if (error instanceof AppError && error.code === "AGENT_FILE_NOT_FOUND") {
      return row.handle;
    }
    throw error;
  }
}
