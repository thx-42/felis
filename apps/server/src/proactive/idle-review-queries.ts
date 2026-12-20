import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  type SQL,
} from "drizzle-orm";
import { readsThread } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  channel,
  idleReviewState,
  member,
  message,
  run,
  thread,
} from "../db/schema.ts";

export type AgentEntry = {
  memberId: string;
  agentId: string;
  workspaceId: string;
  ownerUserId: string | null;
};

/** Conversations an idle pass may look at: none of a project, workflow, artifact or goal. */
const reviewable = () =>
  and(
    isNull(channel.projectId),
    isNull(thread.workflowRunId),
    eq(thread.hidden, false),
    eq(thread.forArtifact, false),
    eq(thread.forGoal, false),
    eq(thread.temporary, false),
  );

export function candidateThreads(db: Database) {
  return db
    .select({ thread, channel })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(reviewable())
    .all();
}

export function busyThreads(db: Database): Set<string> {
  const rows = db
    .selectDistinct({ threadId: run.threadId })
    .from(run)
    .where(inArray(run.status, ["running", "waiting"]))
    .all();
  return new Set(rows.map((row) => row.threadId));
}

export function latestVisibleMessage(db: Database, threadId: string) {
  return db
    .select({ id: message.id, createdAt: message.createdAt })
    .from(message)
    .where(and(eq(message.threadId, threadId), eq(message.hidden, false)))
    .orderBy(desc(message.id))
    .limit(1)
    .get();
}

export function activeAgents(db: Database): AgentEntry[] {
  return db
    .select({
      memberId: member.id,
      agentId: agent.id,
      workspaceId: member.workspaceId,
      ownerUserId: agent.ownerUserId,
    })
    .from(member)
    .innerJoin(
      agent,
      and(
        eq(agent.id, member.agentId),
        eq(agent.workspaceId, member.workspaceId),
      ),
    )
    .where(isNull(agent.retiredAt))
    .all();
}

export function isAgentBusy(db: Database, memberId: string): boolean {
  return (
    db
      .select({ id: run.id })
      .from(run)
      .where(
        and(
          eq(run.agentMemberId, memberId),
          inArray(run.status, ["running", "waiting"]),
        ),
      )
      .get() !== undefined
  );
}

/** The workspace's reviewable threads that every one of `readers` may read. */
export function agentThreads(
  db: Database,
  workspaceId: string,
  readers: readonly string[],
  also?: SQL,
) {
  return db
    .select({ thread, channel })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(and(eq(channel.workspaceId, workspaceId), reviewable(), also))
    .all()
    .filter((place) => readers.every((id) => readsThread(db, place, id)));
}

export function latestActivityAt(
  db: Database,
  threadIds: string[],
): Date | null {
  if (threadIds.length === 0) return null;
  const row = db
    .select({ at: message.createdAt })
    .from(message)
    .where(and(inArray(message.threadId, threadIds), eq(message.hidden, false)))
    .orderBy(desc(message.createdAt))
    .limit(1)
    .get();
  return row?.at ?? null;
}

export function formatDigestList(
  places: ReturnType<typeof agentThreads>,
): string {
  const body = places
    .map(({ thread: t }) => {
      const digest = t.digest;
      const lines = [`- [${t.id}] ${t.title}`];
      const summary = digest?.summary ?? t.summary;
      if (summary) lines.push(`  Summary: ${summary}`);
      if (digest?.done.length) lines.push(`  Done: ${digest.done.join("; ")}`);
      if (digest?.open.length) lines.push(`  Open: ${digest.open.join("; ")}`);
      if (digest?.canContinueAlone) lines.push("  Can continue alone: yes");
      return lines.join("\n");
    })
    .join("\n");
  return `<thread-digests>\n${body}\n</thread-digests>`;
}

export function markReviewed(
  db: Database,
  workspaceId: string,
  agentMemberId: string,
  now: Date,
): void {
  db.insert(idleReviewState)
    .values({ agentMemberId, workspaceId, lastReviewedAt: now })
    .onConflictDoUpdate({
      target: idleReviewState.agentMemberId,
      set: { lastReviewedAt: now },
    })
    .run();
}

export function pickHumanAndThreads(
  db: Database,
  entry: AgentEntry,
  openUpdated: ReturnType<typeof agentThreads>,
) {
  const candidates = db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(
      and(eq(member.workspaceId, entry.workspaceId), isNotNull(member.userId)),
    )
    .orderBy(asc(member.id))
    .all()
    .filter(
      (row) => entry.ownerUserId === null || row.userId === entry.ownerUserId,
    );
  for (const human of candidates) {
    if (!human.userId) continue;
    const readable = openUpdated.filter((place) =>
      readsThread(db, place, human.id),
    );
    if (readable.length > 0) {
      return {
        human: { id: human.id, userId: human.userId },
        threads: readable,
      };
    }
  }
  return undefined;
}
