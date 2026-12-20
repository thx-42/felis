import type { Database } from "../db/database.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";

/** One file waiting its turn to be read. */
export type ReadingJob = {
  deps: { db: Database; dataDir: string };
  target: LibraryTarget;
  path: string;
};

/** The files waiting, oldest first: one is read at a time for the server. */
export const readingLine: ReadingJob[] = [];

/** Its place in the line (1 is next), or null when it is not waiting. */
export function placeInLine(
  target: LibraryTarget,
  path: string,
): number | null {
  const key = libraryKey(target);
  const index = readingLine.findIndex(
    (job) => job.path === path && libraryKey(job.target) === key,
  );
  return index === -1 ? null : index + 1;
}
