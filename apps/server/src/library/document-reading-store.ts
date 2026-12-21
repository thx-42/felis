import type {
  DocumentData,
  DocumentParty,
  DocumentReadMethod,
} from "@felis/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import { linkDocumentParties } from "../documents/link-parties.ts";
import { AppError } from "../errors.ts";
import {
  type ReadingFollowUp,
  recordFollowUpForReading,
} from "../follow-ups/store.ts";
import { ensureDocumentTables, indexDocument } from "./document-index.ts";
import {
  companionContent,
  documentPreamble,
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
  parties: DocumentParty[];
  followUp: ReadingFollowUp | null;
  readerMemberId: string;
  masker: Masker;
};

/**
 * Records the text and writes the method in the companion note; the file
 * stays pending until the agent read it too, so a restart resumes that step.
 */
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
      companionContent(header, notes, documentPreamble(content.body)),
    );
    indexDocument(
      deps.db,
      target,
      storedDocumentOf(path, { ...content, header }),
    );
  });
}

/** The text a previous run already extracted, if any. */
export function storedExtraction(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
): ExtractedDocument | null {
  const row = deps.db
    .select()
    .from(documentText)
    .where(
      and(
        eq(documentText.libraryKey, libraryKey(target)),
        eq(documentText.path, path),
      ),
    )
    .get();
  if (row?.text == null || row.method == null) return null;
  return { text: row.text, method: row.method, pages: row.pages };
}

/** Inserts the initial pending row for a newly created document. */
export function insertPendingDocument(
  db: Database,
  scope: string,
  path: string,
): void {
  db.insert(documentText)
    .values({
      libraryKey: scope,
      path,
      status: "pending",
      text: null,
      method: null,
      pages: 0,
      addedAt: new Date(),
      readAt: null,
    })
    .run();
}

/** The file is fully read: its text, and what the agent noted of it. */
export function markDocumentRead(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
): void {
  const scope = libraryKey(target);
  ensureDocumentTables(deps.db);
  deps.db.transaction((tx) => {
    tx.update(documentText)
      .set({ status: "read" })
      .where(
        and(eq(documentText.libraryKey, scope), eq(documentText.path, path)),
      )
      .run();
    tx.run(
      sql`UPDATE document_meta SET status = 'read' WHERE library_key = ${scope} AND path = ${path}`,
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
    const linked = linkDocumentParties({
      db: deps.db,
      target,
      path,
      document: stored,
      parties: reading.parties,
      readerMemberId: reading.readerMemberId,
      masker: reading.masker,
    });
    const header: Record<string, unknown> = {
      ...content.header,
      type: reading.type,
      date: reading.date ?? content.header.date,
      summary: reading.summary,
      data: reading.data,
      people: linked.people,
      classified_by: reading.readerMemberId,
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
    const addedBy = stored.addedBy;
    if (reading.followUp !== null && addedBy !== null) {
      recordFollowUpForReading(deps, target, path, {
        followUp: reading.followUp,
        addedBy,
        readerMemberId: reading.readerMemberId,
        masker: reading.masker,
      });
    }
  });
}
