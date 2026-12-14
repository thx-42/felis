import type { MakingThread, Thread } from "@felis/shared";
import { and, desc, eq, exists, notExists, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { insertThread } from "../chat/branch.ts";
import { openDm } from "../chat/dms.ts";
import { eraseMaking } from "../chat/erase-making.ts";
import { threadWriter } from "../chat/threads.ts";
import { artifact } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { channel, member, message, thread } from "../db/schema.ts";
import type { RunService } from "../runs/service.ts";
import { workingIn } from "../runs/working.ts";

/**
 * A conversation with an agent to make an artifact in (D-241): private like
 * their chat, but shown on the artifact's page and not among the messages.
 */
export function newMakingThread(
  db: Database,
  userId: string,
  agentId: string,
  title: string,
): Thread {
  const { threadId } = openDm(db, userId, agentId);
  return insertThread(db, threadId, {
    memberId: threadWriter(db, userId, threadId).id,
    title,
    titled: true,
    forArtifact: true,
  });
}

/**
 * Those of one human that were put to use, latest first. One that goes on in
 * another, with what was made there, is not something to come back to.
 */
export function listMakingThreads(
  db: Database,
  userId: string,
  workspaceId: string,
): MakingThread[] {
  const later = alias(thread, "later");
  const used = or(
    and(
      exists(db.select().from(message).where(eq(message.threadId, thread.id))),
      notExists(
        db.select().from(later).where(eq(later.parentThreadId, thread.id)),
      ),
    ),
    exists(db.select().from(artifact).where(eq(artifact.threadId, thread.id))),
  );
  return db
    .select({ thread, agentMemberId: channel.principalAgentMemberId })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .innerJoin(member, eq(member.id, channel.dmMemberId))
    .where(
      and(
        eq(thread.forArtifact, true),
        eq(channel.workspaceId, workspaceId),
        eq(member.userId, userId),
        used,
      ),
    )
    .orderBy(desc(thread.createdAt), desc(thread.id))
    .all()
    .map((row) => ({
      threadId: row.thread.id,
      title: row.thread.title,
      agentMemberId: row.agentMemberId,
      working: workingIn(db, row.thread.id).length > 0,
    }));
}

/** Whether an artifact is made there, on its own page. */
export function isMakingThread(db: Database, threadId: string): boolean {
  return (
    db
      .select({ made: thread.forArtifact })
      .from(thread)
      .where(eq(thread.id, threadId))
      .get()?.made ?? false
  );
}

/**
 * Once its last artifact is deleted, the conversation goes too: no page would
 * show it any more. Someone else's deletion leaves it to its human.
 */
export async function dropMakingThread(
  db: Database,
  runs: RunService,
  gone: { userId: string; workspaceId: string; threadId: string | null },
): Promise<void> {
  const { threadId, userId, workspaceId } = gone;
  if (threadId === null) return;
  const mine = listMakingThreads(db, userId, workspaceId).some(
    (entry) => entry.threadId === threadId,
  );
  const another = db
    .select({ id: artifact.id })
    .from(artifact)
    .where(eq(artifact.threadId, threadId))
    .get();
  if (mine && !another) await eraseMaking(db, runs, threadId);
}
