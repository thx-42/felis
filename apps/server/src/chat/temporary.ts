import { rm } from "node:fs/promises";
import { and, eq, lt, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { channel, event, thread, upload } from "../db/schema.ts";
import type { createLogger } from "../logger.ts";
import type { RunService } from "../runs/service.ts";
import { handDownFile, handDownStart } from "./hand-down.ts";
import { uploadPath } from "./uploads.ts";

/** Without news from its reader for this long, the thread was left. */
export const abandonedMs = 5 * 60_000;

/**
 * The files of a private conversation: without it, nothing would say any more
 * that they are for its human alone. A room's outlive their thread.
 */
function privateFiles(db: Database, threadId: string) {
  return db
    .select({ id: upload.id, workspaceId: upload.workspaceId })
    .from(upload)
    .innerJoin(thread, eq(thread.id, upload.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(and(eq(thread.id, threadId), eq(channel.kind, "dm")))
    .all();
}

/**
 * Removes a thread, its replies, what the event journal kept of it and, when
 * it is private, the files sent in it that no other conversation shows. `stillGone`, checked before stopping
 * its runs and again in the transaction, may keep it: false when it is not
 * removed after all.
 */
export async function eraseThread(
  db: Database,
  runs: RunService,
  threadId: string,
  stillGone: () => boolean = () => true,
): Promise<boolean> {
  if (!stillGone()) return false;
  await runs.stopThread(threadId);
  let files = privateFiles(db, threadId);
  const erased = db.transaction((tx) => {
    if (!stillGone()) return false;
    // Events hold the streamed text and are not tied to the thread by a key.
    tx.delete(event)
      .where(
        sql`json_extract(${event.payloadJson}, '$.threadId') = ${threadId}`,
      )
      .run();
    handDownStart(tx, threadId);
    files = files.filter((file) => !handDownFile(tx, file.id, threadId));
    for (const { id } of files) {
      tx.delete(upload).where(eq(upload.id, id)).run();
    }
    tx.delete(thread).where(eq(thread.id, threadId)).run();
    return true;
  });
  const { dataDir } = runs;
  if (!erased || dataDir === undefined) return erased;
  for (const file of files) {
    await rm(uploadPath(dataDir, file), { force: true });
  }
  return true;
}

/** Whether a temporary thread is still unread since `seenBefore`. */
function abandoned(db: Database, threadId: string, seenBefore?: Date) {
  return (
    db
      .select({ id: thread.id })
      .from(thread)
      .where(
        and(
          eq(thread.id, threadId),
          eq(thread.temporary, true),
          seenBefore && lt(thread.seenAt, seenBefore),
        ),
      )
      .get() !== undefined
  );
}

/**
 * Erases the temporary threads nobody reads any more: every one of them when
 * `seenBefore` is absent, as at startup. A thread read again while the sweep
 * waits on another is kept.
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
  let erased = 0;
  for (const { id } of stale) {
    const left = () => abandoned(db, id, seenBefore);
    if (await eraseThread(db, runs, id, left)) erased += 1;
  }
  return erased;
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
