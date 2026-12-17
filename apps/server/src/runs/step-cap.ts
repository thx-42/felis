import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { toolCall } from "../db/schema.ts";

/** Model steps a turn may take before it stops and asks for another. */
const maxSteps = 30;

/**
 * Making an artifact writes, publishes, reads back and fixes: the usual cap
 * stopped designs before their first version. Still a cap, so a model that
 * loops ends on its own instead of spending credits for ever.
 */
const artifactMaxSteps = 150;

/** Whether creation mode was entered in this conversation, any turn. */
export function artifactModeIn(db: Database, threadId: string): boolean {
  const call = db
    .select({ id: toolCall.id })
    .from(toolCall)
    .where(
      and(
        eq(toolCall.threadId, threadId),
        eq(toolCall.toolName, "begin_artifact"),
        eq(toolCall.status, "done"),
      ),
    )
    .get();
  return call !== undefined;
}

/** The cap of a turn in this conversation, read again at each step. */
export function stepCap(db: Database, threadId: string): number {
  return artifactModeIn(db, threadId) ? artifactMaxSteps : maxSteps;
}
