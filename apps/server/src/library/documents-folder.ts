import { stat } from "node:fs/promises";
import { join } from "node:path";
import { invalid, isNotFound } from "./note-errors.ts";

const folderName = "documents";

/**
 * Whether a top folder of the library is `documents/`. A disk that ignores case
 * (a Mac's) opens it as `Documents` or `documentſ` too; elsewhere such a folder
 * may be the person's own, if it already exists beside it.
 */
export async function isDocumentsFolder(
  root: string,
  name: string,
): Promise<boolean> {
  if (name === folderName) return true;
  if (name.normalize("NFKC").toLowerCase() !== folderName) return false;
  const [folder, documents] = await Promise.all(
    [name, folderName].map(async (one) => {
      try {
        return await stat(join(root, one));
      } catch (cause) {
        if (isNotFound(cause)) return null;
        throw invalid("noteListFailed", { directory: root }, cause);
      }
    }),
  );
  // Not there yet: refused, it could become the real one.
  if (!folder) return true;
  return folder.ino === documents?.ino && folder.dev === documents.dev;
}

/**
 * `documents/` holds the library's files and their companion notes (D-300):
 * a note written, moved or deleted there would break a file.
 */
export async function assertNotDocuments(
  root: string,
  path: string,
): Promise<void> {
  const [top = "", ...inside] = path.split("/");
  // A note at the root may be called Documents: it is not in the folder.
  if (inside.length === 0 && top !== folderName) return;
  if (await isDocumentsFolder(root, top)) {
    throw invalid("noteInDocuments", { path });
  }
}
