import { and, eq, lt, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { event, thread } from "../db/schema.ts";
import type { createLogger } from "../logger.ts";
import type { RunService } from "../runs/service.ts";

/** Without news from its reader for this long, the thread was left. */
export const abandonedMs = 5 * 60_000;

/** Removes a thread, its replies and what the event journal kept of it. */
export async function eraseThread(
  db: Database,
  runs: RunService,
  threadId: string,
): Promise<void> {
  await runs.stopThread(threadId);
  db.transaction((tx) => {
    // Events hold the streamed text and are not tied to the thread by a key.
    tx.delete(event)
      .where(
        sql`json_extract(${event.payloadJson}, '$.threadId') = ${threadId}`,
      )
      .run();
    tx.delete(thread).where(eq(thread.id, threadId)).run();
  });
}

/**
 * Erases the temporary threads nobody reads any more: every one of them when
 * `seenBefore` is absent, as at startup.
 */
export async function sweepTemporary(
  db: Database,
  runs: RunService,
  seenBefore?: Date,
): Promise<number> {
  const stale = db
    .select({ id: thread.id })
    .from(thread)
    .where(
      and(
        eq(thread.temporary, true),
        seenBefore && lt(thread.seenAt, seenBefore),
      ),
    )
    .all();
  for (const { id } of stale) await eraseThread(db, runs, id);
  return stale.length;
}

/** Every minute, erases the temporary threads their reader has left. */
export function watchAbandoned(
  db: Database,
  runs: RunService,
  logger: ReturnType<typeof createLogger>,
): void {
  setInterval(() => {
    const before = new Date(Date.now() - abandonedMs);
    sweepTemporary(db, runs, before).catch((error: unknown) => {
      logger.error({ err: error }, "Temporary threads not deleted");
    });
  }, 60_000).unref();
}
