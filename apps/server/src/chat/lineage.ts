import { and, asc, eq, gt, lt, lte } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message, thread } from "../db/schema.ts";

type Row = typeof message.$inferSelect;

/**
 * What a thread continues: the conversation it comes from, up to its origin
 * message (without it for a fork), oldest first (D-056).
 */
export function inheritedMessages(db: Database, threadId: string): Row[] {
  const parts: Row[][] = [];
  let current = db.select().from(thread).where(eq(thread.id, threadId)).get();
  while (current?.parentThreadId && current.parentMessageId) {
    const { parentThreadId, parentMessageId, forked } = current;
    const upTo = forked ? lt : lte;
    parts.unshift(
      db
        .select()
        .from(message)
        .where(
          and(
            eq(message.threadId, parentThreadId),
            upTo(message.id, parentMessageId),
          ),
        )
        .orderBy(asc(message.id))
        .all(),
    );
    current = db
      .select()
      .from(thread)
      .where(eq(thread.id, parentThreadId))
      .get();
  }
  return parts.flat();
}

/** Full history for attribution and inspection, independent of compaction. */
export function contextMessages(db: Database, threadId: string): Row[] {
  const own = db
    .select()
    .from(message)
    .where(eq(message.threadId, threadId))
    .orderBy(asc(message.id))
    .all();
  return [...inheritedMessages(db, threadId), ...own];
}

/** Legacy summaries had no timestamp and did not cover the full history. */
export function modelHistory(db: Database, threadId: string) {
  const saved = db
    .select({
      summary: thread.summary,
      at: thread.summarizedAt,
      through: thread.summarizedThrough,
    })
    .from(thread)
    .where(eq(thread.id, threadId))
    .get();
  if (!saved?.at || !saved.summary || !saved.through) {
    return { recap: undefined, rows: contextMessages(db, threadId) };
  }
  const rows = db
    .select()
    .from(message)
    .where(and(eq(message.threadId, threadId), gt(message.id, saved.through)))
    .orderBy(asc(message.id))
    .all();
  return { recap: { id: saved.through, text: saved.summary }, rows };
}
