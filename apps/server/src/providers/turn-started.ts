import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { run } from "../db/schema.ts";

/**
 * Whether this turn is already under way: a new one has no provider yet, and
 * a replayed request has no turn at all. Limits only stop what has not begun.
 */
export function turnStarted(db: Database, runId: string): boolean {
  const row = db
    .select({ providerId: run.providerId })
    .from(run)
    .where(eq(run.id, runId))
    .get();
  return row !== undefined && row.providerId !== "";
}
