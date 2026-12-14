import { and, eq } from "drizzle-orm";
import { artifact } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { thread } from "../db/schema.ts";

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
  const making = db
    .select({ id: thread.id })
    .from(thread)
    .where(and(eq(thread.id, threadId), eq(thread.forArtifact, true)))
    .get();
  return making?.id ?? null;
}
