import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import { unanalyzedDocuments } from "../library/document-index.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { enqueueReading } from "./reading-queue.ts";

const uuidSchema = z.uuid();

function targetOfKey(key: string): LibraryTarget | null {
  if (key.startsWith("agent:")) {
    const id = key.slice("agent:".length);
    return uuidSchema.safeParse(id).success ? { kind: "agent", id } : null;
  }
  return uuidSchema.safeParse(key).success ? key : null;
}

/** Read files that no agent could analyse wait for one again (D-305). */
function requeueUnanalyzed(db: Database): void {
  for (const row of unanalyzedDocuments(db)) {
    db.update(documentText)
      .set({ stage: "textOnly", problem: "noReader" })
      .where(
        and(
          eq(documentText.libraryKey, row.libraryKey),
          eq(documentText.path, row.path),
        ),
      )
      .run();
  }
  db.update(documentText)
    .set({ status: "pending", stage: "queued", problem: null })
    .where(
      and(
        eq(documentText.stage, "textOnly"),
        eq(documentText.problem, "noReader"),
      ),
    )
    .run();
}

/**
 * At server startup: files left pending by a previous run are read again, and so
 * are those no agent could read then: one may be there now.
 */
export async function resumePendingReadings(deps: {
  db: Database;
  dataDir: string;
}): Promise<void> {
  requeueUnanalyzed(deps.db);
  const rows = deps.db
    .select({ libraryKey: documentText.libraryKey, path: documentText.path })
    .from(documentText)
    .where(
      or(
        eq(documentText.status, "pending"),
        inArray(documentText.stage, ["queued", "text", "analysis"]),
      ),
    )
    .all();
  for (const row of rows) {
    const target = targetOfKey(row.libraryKey);
    if (target !== null) enqueueReading(deps, target, row.path);
  }
}
