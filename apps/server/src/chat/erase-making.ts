import { eq } from "drizzle-orm";
import { artifact } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { thread } from "../db/schema.ts";
import type { RunService } from "../runs/service.ts";
import { eraseThread } from "./temporary.ts";

function has(
  db: Database,
  table: typeof artifact | typeof thread,
  where: ReturnType<typeof eq>,
): boolean {
  return (
    db.select({ id: table.id }).from(table).where(where).get() !== undefined
  );
}

/**
 * Removes the conversation an artifact was made in, then those it continued
 * and that no page shows any more (D-241). One that another still continues
 * stays: its messages are read there.
 */
export async function eraseMaking(
  db: Database,
  runs: RunService,
  threadId: string,
): Promise<void> {
  let next: string | null = threadId;
  while (next !== null) {
    const id: string = next;
    if (has(db, thread, eq(thread.parentThreadId, id))) return;
    if (id !== threadId && has(db, artifact, eq(artifact.threadId, id))) return;
    const row = db.select().from(thread).where(eq(thread.id, id)).get();
    if (!row?.forArtifact) return;
    await eraseThread(db, runs, id);
    next = row.parentThreadId;
  }
}
