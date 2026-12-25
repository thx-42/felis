import type { DocumentStatus } from "@felis/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, documentText } from "../db/schema.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";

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
