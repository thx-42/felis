import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, member, user } from "../db/schema.ts";

/** How the agent names each member of the workspace in its prompt. */
export function memberHandles(db: Database, workspaceId: string) {
  const rows = db
    .select({
      id: member.id,
      human: user.handle,
      bot: agent.handle,
      person: member.displayName,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.workspaceId, workspaceId))
    .all();
  return new Map(
    rows.map((row) => [
      row.id,
      {
        // A person without a felis account goes by their name (D-296).
        handle: row.human ?? row.bot ?? row.person ?? "inconnu",
        kind: row.bot ? "agent" : "humain",
      },
    ]),
  );
}

export type Handles = ReturnType<typeof memberHandles>;
