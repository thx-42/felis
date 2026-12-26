import type { Message, ThreadState } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { requireMember } from "../api/session.ts";
import type { Database } from "../db/database.ts";
import { type member, message, readMarker, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readsThread, threadPlace, writesIn } from "./access.ts";
import { readCard } from "./card.ts";
import { inheritedMessages } from "./lineage.ts";
import { readMentions } from "./mentions.ts";

/** The user's membership of a thread's workspace, if they may read it. */
export function threadMember(
  db: Database,
  userId: string,
  threadId: string,
): typeof member.$inferSelect {
  const place = threadPlace(db, threadId);
  if (!place) {
    throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
  }
  const found = requireMember(db, userId, place.channel.workspaceId);
  // Outsiders learn nothing: a thread they may not read does not exist.
  if (!readsThread(db, place, found.id)) {
    throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
  }
  return found;
}

/** The same, for what only someone who may write there does (D-230). */
export function threadWriter(
  db: Database,
  userId: string,
  threadId: string,
): typeof member.$inferSelect {
  const found = threadMember(db, userId, threadId);
  const room = threadPlace(db, threadId)?.channel;
  if (!room || !writesIn(db, room, found.id)) {
    throw new AppError("ROOM_FORBIDDEN", "chat:errors.roomReadOnly");
  }
  return found;
}

function toMessage(row: typeof message.$inferSelect): Message {
  return {
    id: row.id,
    authorMemberId: row.authorMemberId,
    bodyMd: row.bodyMd,
    runId: row.runId,
    card: readCard(row.card),
    ...(row.hidden && { hidden: true }),
    mentions: readMentions(row.mentions),
    ...(row.replyToId && { replyToId: row.replyToId }),
    ...(row.forMemberId && { forMemberId: row.forMemberId }),
    ...(row.delivery && !row.deliveredAt && { pending: row.delivery }),
    createdAt: row.createdAt.toISOString(),
  };
}

/** A thread's messages, who reads them, and the message it was opened under. */
export function listMessages(
  db: Database,
  userId: string,
  threadId: string,
): Pick<
  ThreadState,
  "messages" | "selfMemberId" | "origin" | "summarizedAt" | "summarizedThrough"
> {
  const self = threadMember(db, userId, threadId);
  const messages = db
    .select()
    .from(message)
    .where(eq(message.threadId, threadId))
    .orderBy(asc(message.id))
    .all()
    .map(toMessage);
  const row = db.select().from(thread).where(eq(thread.id, threadId)).get();
  // A fork already holds its origin, rewritten or not.
  const origin =
    row && !row.forked
      ? inheritedMessages(db, threadId).find(
          (entry) => entry.id === row.parentMessageId,
        )
      : undefined;
  return {
    messages,
    summarizedAt: row?.summarizedAt?.toISOString() ?? null,
    summarizedThrough: row?.summarizedThrough ?? null,
    selfMemberId: self.id,
    origin: origin ? toMessage(origin) : null,
  };
}

/** Moves the read marker forward, never backwards (ids are increasing v7). */
export function markRead(
  db: Database,
  userId: string,
  threadId: string,
  messageId: string,
): void {
  const membership = threadMember(db, userId, threadId);
  const target = db
    .select({ id: message.id })
    .from(message)
    .where(and(eq(message.id, messageId), eq(message.threadId, threadId)))
    .get();
  if (!target) {
    throw new AppError("NOT_FOUND", "chat:errors.messageNotInThread");
  }

  const existing = db
    .select()
    .from(readMarker)
    .where(
      and(
        eq(readMarker.memberId, membership.id),
        eq(readMarker.threadId, threadId),
      ),
    )
    .get();
  if (!existing) {
    db.insert(readMarker)
      .values({
        memberId: membership.id,
        threadId,
        lastReadMessageId: messageId,
      })
      .run();
    return;
  }
  if (messageId > existing.lastReadMessageId) {
    db.update(readMarker)
      .set({ lastReadMessageId: messageId })
      .where(
        and(
          eq(readMarker.memberId, membership.id),
          eq(readMarker.threadId, threadId),
        ),
      )
      .run();
  }
}
