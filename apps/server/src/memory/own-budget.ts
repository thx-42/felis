import { readFileSync } from "node:fs";
import type { MemoryRoom } from "@felis/shared";
import { eq } from "drizzle-orm";
import { parseAgentFile } from "../agents/agent-file.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { budgets } from "./memory-block.ts";

const share: Record<MemoryRoom, number> = { small: 0.5, medium: 1, large: 2 };

/** The tokens an agent's own memory may take in its prompt, as a human set it. */
export function ownBudget(db: Database, agentMemberId: string): number {
  const row = db
    .select({ filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, agentMemberId))
    .get();
  if (!row) return budgets.own;
  try {
    const { header } = parseAgentFile(readFileSync(row.filePath, "utf8"));
    return budgets.own * share[header.memoryRoom ?? "medium"];
  } catch {
    // An unreadable file is reported where the agent runs: its room is not the news.
    return budgets.own;
  }
}
