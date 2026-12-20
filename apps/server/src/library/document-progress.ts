import type { DocumentProblem, DocumentStage } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { documentText } from "../db/schema.ts";
import { placeInLine } from "../documents/reading-line.ts";
import { enqueueReading } from "../documents/reading-queue.ts";
import { AppError } from "../errors.ts";
import { documentNotFound } from "./document-errors.ts";
import type { DocumentDeps } from "./document-reading-store.ts";
import { type LibraryTarget, libraryKey } from "./note-file.ts";

/** Where its reading is, and its place in line while it waits (D-305). */
export function progressOf(
  target: LibraryTarget,
  path: string,
  row: { stage: DocumentStage; problem: DocumentProblem | null } | undefined,
) {
  const stage = row?.stage ?? "queued";
  return {
    stage,
    problem: row?.problem ?? null,
    position: stage === "queued" ? placeInLine(target, path) : null,
  };
}

/**
 * Reads a file again (D-305): its text if it could not be read, the agent's
 * part if only that failed, or all of it for a sheet read before D-307. A
 * file being read is left alone.
 */
export function retryReading(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  skipBusy = false,
): boolean {
  const scope = libraryKey(target);
  const where = and(
    eq(documentText.libraryKey, scope),
    eq(documentText.path, path),
  );
  const row = deps.db
    .select({ stage: documentText.stage })
    .from(documentText)
    .where(where)
    .get();
  if (!row) throw documentNotFound(path);
  if (
    row.stage !== "failed" &&
    row.stage !== "textOnly" &&
    row.stage !== "done"
  ) {
    if (skipBusy) return false;
    throw new AppError("INVALID_REQUEST", "library:errors.documentBusy", {
      params: { path },
    });
  }
  deps.db
    .update(documentText)
    .set({ status: "pending", stage: "queued", problem: null })
    .where(where)
    .run();
  enqueueReading(deps, target, path);
  return true;
}
