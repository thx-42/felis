import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { artifact } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { thread, workflowChat } from "../db/schema.ts";

/** The artifact whose own conversation a thread is, if any (D-245). */
export function artifactOfThread(
  db: Pick<Database, "select">,
  threadId: string,
) {
  return db
    .select()
    .from(artifact)
    .where(eq(artifact.chatThreadId, threadId))
    .get();
}

/**
 * A conversation opened to make an artifact is the first one's own; anything
 * born elsewhere gets one of its own when it is first asked for.
 */
export function claimed(
  db: Pick<Database, "select">,
  threadId: string | null,
): string | null {
  if (threadId === null || artifactOfThread(db, threadId)) return null;
  const automation = db
    .select({ id: workflowChat.threadId })
    .from(workflowChat)
    .where(eq(workflowChat.threadId, threadId))
    .get();
  if (automation) return null;
  const making = db
    .select({ id: thread.id })
    .from(thread)
    .where(and(eq(thread.id, threadId), eq(thread.forArtifact, true)))
    .get();
  return making?.id ?? null;
}

/**
 * Where a thread that is an artifact's own conversation is read (D-245): over
 * the place it was born in, else, that place deleted, over its channel's main
 * conversation. Null for any other thread.
 */
export function artifactOver(
  db: Pick<Database, "select">,
  threadId: string,
): { id: string; birthThreadId: string } | null {
  const own = artifactOfThread(db, threadId);
  if (!own || own.threadId === threadId) return null;
  if (own.threadId !== null) return { id: own.id, birthThreadId: own.threadId };
  const main = alias(thread, "main");
  const found = db
    .select({ id: main.id })
    .from(thread)
    .innerJoin(main, eq(main.channelId, thread.channelId))
    .where(and(eq(thread.id, threadId), eq(main.isMain, true)))
    .get();
  return found ? { id: own.id, birthThreadId: found.id } : null;
}
