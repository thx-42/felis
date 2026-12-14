import { mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { changingLibrary } from "./library-lock.ts";
import { libraryRoot, noteFilePath, readNoteContent } from "./note-file.ts";

/**
 * Moves a note into the library's `.trash` folder, as Obsidian does: gone from
 * the library, still on disk if it has to come back.
 */
export function trashNote(
  dataDir: string,
  workspaceId: string,
  path: string,
  now = new Date(),
): Promise<void> {
  return changingLibrary(dataDir, workspaceId, async () => {
    // Fails first if the note is missing or leads outside the library.
    await readNoteContent(dataDir, workspaceId, path);
    const root = libraryRoot(dataDir, workspaceId);
    const stamp = now.toISOString().replace(/[-:.]/g, "").slice(0, 18);
    const target = `${join(root, ".trash", ...path.split("/"))} ${stamp}.md`;
    await mkdir(dirname(target), { recursive: true });
    await rename(noteFilePath(root, path), target);
  });
}
