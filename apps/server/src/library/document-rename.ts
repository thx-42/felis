import type { DocumentDetail } from "@felis/shared";
import type { CardViewer } from "../people/card-access.ts";
import { assertDocumentPath } from "./document-files.ts";
import { indexDocument } from "./document-index.ts";
import { companionContent, storedDocumentOf } from "./document-note.ts";
import type { DocumentDeps } from "./document-reading-store.ts";
import { readDocument } from "./document-store.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryRoot,
  readNoteContent,
  writeNoteContent,
} from "./note-file.ts";

/**
 * Gives a file's sheet a human's title: the file keeps its own name, and a
 * later reading by the agent keeps this title.
 */
export async function renameDocument(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  title: string,
  options: { viewer?: CardViewer } = {},
): Promise<DocumentDetail> {
  const safePath = assertDocumentPath(path);
  await changingLibrary(deps.dataDir, target, async () => {
    const content = await readNoteContent(deps.dataDir, target, safePath);
    const stored = storedDocumentOf(safePath, content);
    const header = { ...content.header, title, title_by_human: true };
    await writeNoteContent(
      libraryRoot(deps.dataDir, target),
      safePath,
      companionContent(header, stored.notes),
    );
    indexDocument(
      deps.db,
      target,
      storedDocumentOf(safePath, { ...content, header }),
    );
  });
  return readDocument(deps, target, safePath, options);
}
