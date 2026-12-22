import {
  type DocumentStatus,
  type IngestionMode,
  ingestionBatchSize,
} from "@felis/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, documentIngestion, documentText } from "../db/schema.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";

export function ingestionModeOf(
  db: Database,
  workspaceId: string,
): IngestionMode {
  const row = db
    .select({ mode: documentIngestion.mode })
    .from(documentIngestion)
    .where(eq(documentIngestion.workspaceId, workspaceId))
    .get();
  return row?.mode ?? "auto";
}

export function saveIngestionMode(
  db: Database,
  workspaceId: string,
  mode: IngestionMode,
): void {
  db.insert(documentIngestion)
    .values({ workspaceId, mode })
    .onConflictDoUpdate({
      target: documentIngestion.workspaceId,
      set: { mode },
    })
    .run();
}

/** Whether a file whose text was just read waits before being classified. */
export function holdsForLater(db: Database, target: LibraryTarget): boolean {
  return ingestionModeOf(db, workspaceOfLibrary(db, target)) !== "auto";
}

/** The workspace's library and those of its agents, or of one owner's only. */
export function librariesToIngest(
  db: Database,
  workspaceId: string,
  ownerUserId?: string,
): LibraryTarget[] {
  const agents = db
    .select({ id: agent.id })
    .from(agent)
    .where(
      and(
        eq(agent.workspaceId, workspaceId),
        ownerUserId ? eq(agent.ownerUserId, ownerUserId) : undefined,
      ),
    )
    .all();
  return [
    workspaceId,
    ...agents.map((row) => ({ kind: "agent" as const, id: row.id })),
  ];
}

function inStatus(target: LibraryTarget, statuses: DocumentStatus[]) {
  return and(
    eq(documentText.libraryKey, libraryKey(target)),
    inArray(documentText.status, statuses),
  );
}

function pathsIn(
  db: Database,
  target: LibraryTarget,
  statuses: DocumentStatus[],
): string[] {
  return db
    .select({ path: documentText.path })
    .from(documentText)
    .where(inStatus(target, statuses))
    .orderBy(asc(documentText.addedAt), asc(documentText.path))
    .all()
    .map((row) => row.path);
}

export function countToClassify(
  db: Database,
  targets: readonly LibraryTarget[],
): number {
  return targets.reduce<number>(
    (sum, target) =>
      sum + pathsIn(db, target, ["waiting", "unclassified"]).length,
    0,
  );
}

/** Marks these files as being read again; returns their paths, oldest first. */
export function takeForReading(
  db: Database,
  target: LibraryTarget,
  statuses: DocumentStatus[],
): string[] {
  return db.transaction(() => {
    const paths = pathsIn(db, target, statuses);
    if (paths.length > 0) {
      db.update(documentText)
        .set({ status: "pending", stage: "queued", problem: null })
        .where(inStatus(target, statuses))
        .run();
    }
    return paths;
  });
}

/**
 * A full batch is one of five new files: those that failed before are not
 * counted, so a file that cannot be classified never starts batches by itself.
 */
export function batchIsFull(db: Database, target: LibraryTarget): boolean {
  return (
    ingestionModeOf(db, workspaceOfLibrary(db, target)) === "batch" &&
    pathsIn(db, target, ["waiting"]).length >= ingestionBatchSize
  );
}
