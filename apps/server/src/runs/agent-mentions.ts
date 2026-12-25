import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { writersIn } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { agent, member, message } from "../db/schema.ts";
import { aiSettingsOf } from "../providers/ai-settings.ts";

const handlePattern = /(?<![\w@])@([a-z0-9][a-z0-9_-]{0,63})/gi;

/** The @handles a text names, lowercased, in order, once each. */
export function namedHandles(text: string): string[] {
  const found = [...text.matchAll(handlePattern)].map((match) =>
    (match[1] ?? "").toLowerCase(),
  );
  return [...new Set(found)];
}

/** How many agents answered in a row since the last human message. */
function agentStreak(db: Database, threadId: string, limit: number): number {
  const recent = db
    .select({ userId: member.userId })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), eq(message.hidden, false)))
    .orderBy(desc(message.createdAt), desc(message.id))
    .limit(limit + 1)
    .all();
  const human = recent.findIndex((row) => row.userId !== null);
  return human === -1 ? recent.length : human;
}

/**
 * The agents an agent's last message names by @handle: they answer after it
 * (tranche 8), when they belong to the conversation, are not retired, and
 * agents have not woken each other too often since a human spoke.
 */
export function agentsNamedBy(
  db: Database,
  job: { runId: string; threadId: string; agentMemberId: string },
): string[] {
  const posted = db
    .select({ bodyMd: message.bodyMd, workspaceId: member.workspaceId })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(eq(message.runId, job.runId))
    .orderBy(desc(message.createdAt))
    .limit(1)
    .get();
  if (!posted) return [];
  const handles = namedHandles(posted.bodyMd);
  if (handles.length === 0) return [];
  // The space where they talk says how long they may go on alone.
  const { agentTurns } = aiSettingsOf(db, posted.workspaceId);
  if (
    agentTurns !== null &&
    agentStreak(db, job.threadId, agentTurns) >= agentTurns
  ) {
    return [];
  }
  const rows = db
    .select({ id: member.id, handle: agent.handle })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(member.workspaceId, posted.workspaceId),
        inArray(agent.handle, handles),
        isNotNull(member.agentId),
      ),
    )
    .all()
    .filter((row) => row.id !== job.agentMemberId);
  const ordered = handles.flatMap((handle) =>
    rows.filter((row) => row.handle.toLowerCase() === handle),
  );
  return writersIn(
    db,
    job.threadId,
    ordered.map((row) => row.id),
  );
}
