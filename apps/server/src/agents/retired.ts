import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";

/** A retired agent keeps its messages and answers no more (D-085). */
export function retired(db: Database, memberId: string): boolean {
  const row = db
    .select({ at: agent.retiredAt })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, memberId))
    .get();
  return row?.at != null;
}
