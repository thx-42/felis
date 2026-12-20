import type { DocumentSummary } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { CardViewer } from "../people/card-access.ts";
import { type StoredDocument, storedDocumentOf } from "./document-note.ts";
import {
  classifiedByName,
  documentPeopleOf,
  workspaceOfLibrary,
} from "./document-people.ts";
import { memberLabel } from "./document-view.ts";
import { type LibraryTarget, readNoteContent } from "./note-file.ts";

/** Adds people, their visibility and the classifier's name to search hits. */
export async function enrichDocumentSummaries(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  items: readonly DocumentSummary[],
  options: { viewer?: CardViewer } = {},
): Promise<DocumentSummary[]> {
  const viewer = options.viewer ?? "all";
  const workspaceId = workspaceOfLibrary(deps.db, target);
  const names = new Map<string, string | null>();
  const enriched: DocumentSummary[] = [];
  for (const item of items) {
    let stored: StoredDocument;
    try {
      const content = await readNoteContent(deps.dataDir, target, item.path);
      stored = storedDocumentOf(item.path, content);
    } catch (error) {
      if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") {
        continue;
      }
      throw error;
    }
    const classifiedBy = stored.classifiedBy;
    let name: string | null = null;
    if (classifiedBy !== null) {
      if (!names.has(classifiedBy)) {
        names.set(classifiedBy, await classifiedByName(deps.db, classifiedBy));
      }
      name = names.get(classifiedBy) ?? null;
    }
    enriched.push({
      ...item,
      title: stored.title,
      addedBy: await memberLabel(deps.db, stored.addedBy),
      people: documentPeopleOf(deps.db, workspaceId, stored.people, viewer),
      classifiedBy: name,
    });
  }
  return enriched;
}
