import { eq } from "drizzle-orm";
import { documentText } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type StoredDocument, storedDocumentOf } from "./document-note.ts";
import { type DocumentDeps, unindexedPathsOf } from "./document-people.ts";
import {
  type LibraryTarget,
  libraryKey,
  readNoteContent,
} from "./note-file.ts";

/** Every readable document of one library with its header, sorted by path. */
export async function listStoredDocuments(
  deps: DocumentDeps,
  target: LibraryTarget,
): Promise<StoredDocument[]> {
  const indexed = deps.db
    .select({ path: documentText.path })
    .from(documentText)
    .where(eq(documentText.libraryKey, libraryKey(target)))
    .all()
    .map((row) => row.path);
  const others = await unindexedPathsOf(deps.db, deps.dataDir, target);
  const documents: StoredDocument[] = [];
  for (const path of [...indexed, ...others].sort()) {
    try {
      const content = await readNoteContent(deps.dataDir, target, path);
      documents.push(storedDocumentOf(path, content));
    } catch (error) {
      // Its note was removed since: the index forgets it at its next refresh.
      if (error instanceof AppError && error.code === "NOTE_NOT_FOUND")
        continue;
      throw error;
    }
  }
  return documents;
}
