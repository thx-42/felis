import type { MakingThread, Thread } from "@felis/shared";
import { and, desc, eq, exists, isNull, ne, notExists, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { threadPlace } from "../chat/access.ts";
import { insertThread } from "../chat/branch.ts";
import { openDm } from "../chat/dms.ts";
import { eraseMaking } from "../chat/erase-making.ts";
import { threadWriter } from "../chat/threads.ts";
import { artifact } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import {
  channel,
  member,
  message,
  thread,
  workflowChat,
} from "../db/schema.ts";
import type { RunService } from "../runs/service.ts";
import { workingIn } from "../runs/working.ts";
import { memberOf } from "./access.ts";

/**
 * A conversation with an agent to make an artifact in (D-241): private like
 * their chat, but shown on the artifact's page and not among the messages.
 */
export function newMakingThread(
  db: Database,
  userId: string,
  agentId: string,
  title: string,
  /** Another space than the agent's home: a personal agent has a seat there. */
  workspaceId?: string,
): Thread {
  const { threadId } = openDm(db, userId, agentId, workspaceId);
  return insertThread(db, threadId, {
    memberId: threadWriter(db, userId, threadId).id,
    title,
    titled: true,
    forArtifact: true,
  });
}

/**
 * Those of one human that were put to use, latest first. One that goes on in
 * another, with what was made there, is not something to come back to, nor is
 * the conversation of an artifact born elsewhere (D-245).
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
        // An automation is talked over on its own page (D-415).
        notExists(
          db
            .select()
            .from(workflowChat)
            .where(eq(workflowChat.threadId, thread.id)),
        ),
        notExists(
          db
            .select()
            .from(artifact)
            .where(
              and(
                eq(artifact.chatThreadId, thread.id),
                or(isNull(artifact.threadId), ne(artifact.threadId, thread.id)),
              ),
            ),
        ),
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
 * Once its artifact is deleted, its own conversation goes too: no page would
 * show it any more. Someone else's private one is left to its human.
 */
export async function dropArtifactConversation(
  db: Database,
  runs: RunService,
  gone: { userId: string; workspaceId: string; threadId: string | null },
): Promise<void> {
  const { threadId, userId, workspaceId } = gone;
  if (threadId === null) return;
  const place = threadPlace(db, threadId);
  if (!place?.thread.forArtifact) return;
  const { kind, dmMemberId } = place.channel;
  const reader = memberOf(db, userId, workspaceId)?.id;
  if (kind === "dm" && dmMemberId !== reader) return;
  const another = db
    .select({ id: artifact.id })
    .from(artifact)
    .where(
      or(eq(artifact.threadId, threadId), eq(artifact.chatThreadId, threadId)),
    )
    .get();
  if (!another) await eraseMaking(db, runs, threadId);
}
