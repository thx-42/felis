import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workspace } from "../db/schema.ts";

/** Below the threshold by this much, what costs little to get wrong still needs no one. */
const margin = 25;

/** What is harmless, or backed by another clue, is kept from here on (D-419). */
export const backedThreshold = (threshold: number) => threshold - margin;

export function libraryThreshold(db: Database, workspaceId: string) {
  return (
    db
      .select({ threshold: workspace.libraryConfidence })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .get()?.threshold ?? 100
  );
}
