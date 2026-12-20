import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workspace } from "../db/schema.ts";

export function libraryThreshold(db: Database, workspaceId: string) {
  return (
    db
      .select({ threshold: workspace.libraryConfidence })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .get()?.threshold ?? 100
  );
}
