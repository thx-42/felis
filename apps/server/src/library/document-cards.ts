import { AppError } from "../errors.ts";
import { indexDocument } from "./document-index.ts";
import { companionContent, storedDocumentOf } from "./document-note.ts";
import type { DocumentDeps } from "./document-reading-store.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryRoot,
  readNoteContent,
  writeNoteContent,
} from "./note-file.ts";

/** Links a person or company card to a document, keeping its companion note in step. */
export async function addCardToDocument(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  cardId: string,
): Promise<void> {
  await changingLibrary(deps.dataDir, target, async () => {
    let content: Awaited<ReturnType<typeof readNoteContent>>;
    try {
      content = await readNoteContent(deps.dataDir, target, path);
    } catch (error) {
      if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") return;
      throw error;
    }
    const stored = storedDocumentOf(path, content);
    if (stored.people.includes(cardId)) return;
    const header = { ...content.header, people: [...stored.people, cardId] };
    const root = libraryRoot(deps.dataDir, target);
    await writeNoteContent(root, path, companionContent(header, stored.notes));
    const updated = storedDocumentOf(path, { ...content, header });
    indexDocument(deps.db, target, updated);
  });
}
