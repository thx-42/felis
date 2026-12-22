import { stat } from "node:fs/promises";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { forgetDocument, indexDocument } from "./document-index.ts";
import { indexedTimes } from "./document-meta-queries.ts";
import { storedDocumentOf } from "./document-note.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  isNotFound,
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  readNoteContent,
} from "./note-file.ts";
import { noteFilePath } from "./note-publish.ts";

type Deps = { db: Database; dataDir: string };
type Indexed = { path: string; indexed_at: number | null };

/** Files are looked at by groups: thousands of open handles would run out. */
const statsAtOnce = 200;

/** Never indexed, or its companion note changed or left since. */
async function isStale(root: string, row: Indexed): Promise<boolean> {
  if (row.indexed_at === null) return true;
  try {
    const { ctimeMs } = await stat(noteFilePath(root, row.path));
    return Math.floor(ctimeMs) > row.indexed_at;
  } catch (error) {
    if (isNotFound(error)) return true;
    throw error;
  }
}

async function stalePaths(
  deps: Deps,
  target: LibraryTarget,
): Promise<string[]> {
  const root = libraryRoot(deps.dataDir, target);
  const rows = indexedTimes(deps.db, libraryKey(target));
  const stale: string[] = [];
  for (let start = 0; start < rows.length; start += statsAtOnce) {
    const group = rows.slice(start, start + statsAtOnce);
    const checked = await Promise.all(group.map((row) => isStale(root, row)));
    for (const [index, row] of group.entries()) {
      if (checked[index]) stale.push(row.path);
    }
  }
  return stale;
}

/**
 * Brings the SQLite index level with the companion notes, which people may
 * edit by hand: only the changed ones are read again. The caller must not
 * hold the library.
 */
export async function refreshDocumentIndex(
  deps: Deps,
  target: LibraryTarget,
): Promise<void> {
  if ((await stalePaths(deps, target)).length === 0) return;
  await changingLibrary(deps.dataDir, target, async () => {
    // Asked again once alone: a write in progress was no change made by hand.
    for (const path of await stalePaths(deps, target)) {
      try {
        const content = await readNoteContent(deps.dataDir, target, path);
        indexDocument(deps.db, target, storedDocumentOf(path, content));
      } catch (error) {
        if (!(error instanceof AppError) || error.code !== "NOTE_NOT_FOUND") {
          throw error;
        }
        forgetDocument(deps.db, target, path);
      }
    }
  });
}
