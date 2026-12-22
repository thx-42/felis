import { mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertNotDocuments } from "./documents-folder.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryRoot,
  noteFilePath,
  readNoteContent,
} from "./note-file.ts";

/**
 * Moves a note into the library's `.trash` folder, as Obsidian does: gone from
 * the library, still on disk if it has to come back.
 */
export function trashNote(
  dataDir: string,
  target: LibraryTarget,
  path: string,
  now = new Date(),
): Promise<void> {
  return changingLibrary(dataDir, target, async () => {
    const root = libraryRoot(dataDir, target);
    await assertNotDocuments(root, path);
    // Fails first if the note is missing or leads outside the library.
    await readNoteContent(dataDir, target, path);
    const stamp = now.toISOString().replace(/[-:.]/g, "").slice(0, 18);
    const destination = `${join(root, ".trash", ...path.split("/"))} ${stamp}.md`;
    await mkdir(dirname(destination), { recursive: true });
    await rename(noteFilePath(root, path), destination);
  });
}
