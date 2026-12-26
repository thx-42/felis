import { randomBytes } from "node:crypto";
import { and, asc, eq, lt, lte, ne, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message, thread, upload } from "../db/schema.ts";

type ThreadRow = typeof thread.$inferSelect;

/** Another id at the same place: what orders a v7 is in its first 11 bytes. */
function twinId(id: string): string {
  return id.slice(0, -10) + randomBytes(5).toString("hex");
}

/** Copies what a thread read in the one it continues, before its own words. */
function copyStart(tx: Database, from: ThreadRow, to: ThreadRow): void {
  if (to.parentMessageId === null) return;
  const upTo = to.forked ? lt : lte;
  const rows = tx
    .select()
    .from(message)
    .where(
      and(eq(message.threadId, from.id), upTo(message.id, to.parentMessageId)),
    )
    .orderBy(asc(message.id))
    .all();
  const ids = new Map(rows.map((row) => [row.id, twinId(row.id)]));
  const twin = (id: string | null) => (id ? (ids.get(id) ?? id) : null);
  for (const row of rows) {
    tx.insert(message)
      .values({
        ...row,
        id: ids.get(row.id) ?? twinId(row.id),
        threadId: to.id,
        replyToId: twin(row.replyToId),
        // Its run is gone: nothing waits for it any more.
        deliveredAt: row.deliveredAt ?? (row.duringRunId ? new Date() : null),
      })
      .run();
  }
  tx.update(thread)
    .set({
      parentThreadId: from.parentThreadId,
      parentMessageId: from.parentMessageId,
      forked: from.forked,
      summarizedThrough: twin(to.summarizedThrough),
    })
    .where(eq(thread.id, to.id))
    .run();
}

/**
 * Before a thread goes, each conversation that continues it gets a copy of its
 * start (D-395): neither its reader nor the agent loses what it is about.
 */
export function handDownStart(tx: Database, threadId: string): void {
  const from = tx.select().from(thread).where(eq(thread.id, threadId)).get();
  if (!from) return;
  const next = tx
    .select()
    .from(thread)
    .where(eq(thread.parentThreadId, threadId))
    .all();
  for (const to of next) copyStart(tx, from, to);
}

/**
 * Gives a file of a thread about to go to another conversation of the same
 * channel that still shows it; false when none does.
 */
export function handDownFile(
  tx: Database,
  fileId: string,
  threadId: string,
): boolean {
  const from = tx
    .select({ channelId: thread.channelId })
    .from(thread)
    .where(eq(thread.id, threadId))
    .get();
  if (!from) return false;
  const shown = tx
    .select({ threadId: message.threadId })
    .from(message)
    .innerJoin(thread, eq(thread.id, message.threadId))
    .where(
      and(
        eq(thread.channelId, from.channelId),
        ne(thread.id, threadId),
        sql`instr(${message.bodyMd} || coalesce(${message.mentions}, '') || coalesce(${message.card}, ''), ${fileId}) > 0`,
      ),
    )
    .get();
  if (!shown) return false;
  tx.update(upload)
    .set({ threadId: shown.threadId })
    .where(eq(upload.id, fileId))
    .run();
  return true;
}
