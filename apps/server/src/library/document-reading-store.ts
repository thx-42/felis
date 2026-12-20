import type { DocumentData, DocumentReadMethod } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { ensureDocumentTables, indexDocument } from "./document-index.ts";
import {
  companionContent,
  parseDocumentNotes,
  storedDocumentOf,
} from "./document-note.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  readNoteContent,
  writeNoteContent,
} from "./note-file.ts";

export type DocumentDeps = { db: Database; dataDir: string };

export type ExtractedDocument = {
  text: string;
  method: DocumentReadMethod;
  pages: number;
};

export type AppliedReading = {
  type: string;
  date: string | null;
  summary: string;
  data: DocumentData[];
};

/** Marks the text as read, records it and writes the method in the companion note. */
export function completeDocumentExtraction(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  extracted: ExtractedDocument,
): Promise<void> {
  const scope = libraryKey(target);
  return changingLibrary(deps.dataDir, target, async () => {
    ensureDocumentTables(deps.db);
    deps.db
      .update(documentText)
      .set({
        status: "read",
        text: extracted.text,
        method: extracted.method,
        pages: extracted.pages,
        readAt: new Date(),
      })
      .where(
        and(eq(documentText.libraryKey, scope), eq(documentText.path, path)),
      )
      .run();
    const content = await readNoteContent(deps.dataDir, target, path);
    const header = { ...content.header, read: extracted.method };
    const notes = parseDocumentNotes(content.body);
    await writeNoteContent(
      libraryRoot(deps.dataDir, target),
      path,
      companionContent(header, notes),
    );
    indexDocument(
      deps.db,
      target,
      storedDocumentOf(path, { ...content, header }),
    );
  });
}

/** Marks an unreadable file as failed; its name and notes stay searchable. */
export function markDocumentFailed(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
): Promise<void> {
  const scope = libraryKey(target);
  return changingLibrary(deps.dataDir, target, async () => {
    ensureDocumentTables(deps.db);
    deps.db
      .update(documentText)
      .set({
        status: "failed",
        text: null,
        method: null,
        pages: 0,
        readAt: new Date(),
      })
      .where(
        and(eq(documentText.libraryKey, scope), eq(documentText.path, path)),
      )
      .run();
    let content: Awaited<ReturnType<typeof readNoteContent>>;
    try {
      content = await readNoteContent(deps.dataDir, target, path);
    } catch (error) {
      if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") return;
      throw error;
    }
    indexDocument(deps.db, target, storedDocumentOf(path, content));
  });
}

/** Writes what the reading agent noted into the companion note header. */
export function applyDocumentReading(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  reading: AppliedReading,
): Promise<void> {
  return changingLibrary(deps.dataDir, target, async () => {
    ensureDocumentTables(deps.db);
    const content = await readNoteContent(deps.dataDir, target, path);
    const stored = storedDocumentOf(path, content);
    const header: Record<string, unknown> = {
      ...content.header,
      type: reading.type,
      date: reading.date ?? content.header.date,
      summary: reading.summary,
      data: reading.data,
    };
    await writeNoteContent(
      libraryRoot(deps.dataDir, target),
      path,
      companionContent(header, stored.notes),
    );
    indexDocument(
      deps.db,
      target,
      storedDocumentOf(path, { ...content, header }),
    );
  });
}
