import type {
  DocumentData,
  DocumentParty,
  DocumentProblem,
  DocumentReadMethod,
  DocumentStage,
  DossierEvent,
} from "@felis/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import { linkDocumentParties } from "../documents/link-parties.ts";
import type { Relation } from "../documents/relations.ts";
import { AppError } from "../errors.ts";
import {
  dropProposedFollowUps,
  type ReadingFollowUp,
  recordFollowUpForReading,
} from "../follow-ups/store.ts";
import {
  ensureDocumentTables,
  indexDocument,
  writeDocumentHeader,
} from "./document-index.ts";
import {
  type StoredDocument,
  type StoredParty,
  storedDocumentOf,
} from "./document-note.ts";
import { recordEvents } from "./dossier-store.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryKey,
  readNoteContent,
} from "./note-file.ts";

export type DocumentDeps = { db: Database; dataDir: string };

export type ExtractedDocument = {
  text: string;
  method: DocumentReadMethod;
  pages: number;
};

export type AppliedReading = {
  title: string | null;
  type: string;
  date: string | null;
  summary: string;
  data: DocumentData[];
  relations: Relation[];
  events: DossierEvent[];
  text: string;
  parties: DocumentParty[];
  followUp: ReadingFollowUp | null;
  readerMemberId: string;
  masker: Masker;
};

/**
 * Records the text and writes the method in the companion note. The file stays
 * pending until the agent read it too, so a restart resumes that step, or is
 * held as waiting in the same write, so a restart does not classify it.
 */
export function completeDocumentExtraction(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  extracted: ExtractedDocument,
  fingerprint: string,
  status: "pending" | "waiting",
): Promise<void> {
  const scope = libraryKey(target);
  return changingLibrary(deps.dataDir, target, async () => {
    ensureDocumentTables(deps.db);
    deps.db
      .update(documentText)
      .set({
        fingerprint,
        text: extracted.text,
        method: extracted.method,
        pages: extracted.pages,
        readAt: new Date(),
        status,
        ...(status === "waiting" ? { stage: "textOnly" as const } : {}),
      })
      .where(
        and(eq(documentText.libraryKey, scope), eq(documentText.path, path)),
      )
      .run();
    const content = await readNoteContent(deps.dataDir, target, path);
    const header = { ...content.header, read: extracted.method };
    await writeDocumentHeader(deps, target, path, { ...content, header });
  });
}

/** The text a previous run already extracted, if any. */
export function storedExtraction(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  fingerprint: string,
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
  if (
    row?.text == null ||
    row.method == null ||
    row.fingerprint !== fingerprint
  )
    return null;
  return { text: row.text, method: row.method, pages: row.pages };
}

/** The file is done: read, or left unclassified until someone asks again. */
export function markDocumentDone(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  status: "read" | "unclassified",
  problem: DocumentProblem | null,
): void {
  deps.db
    .update(documentText)
    .set({ status, stage: problem ? "textOnly" : "done", problem })
    .where(
      and(
        eq(documentText.libraryKey, libraryKey(target)),
        eq(documentText.path, path),
      ),
    )
    .run();
}

/** Where a file's reading is now, and why it stopped if it did (D-305). */
export function setDocumentStage(
  deps: Pick<DocumentDeps, "db">,
  target: LibraryTarget,
  path: string,
  stage: DocumentStage,
  problem: DocumentProblem | null = null,
): void {
  deps.db
    .update(documentText)
    .set({ stage, problem })
    .where(
      and(
        eq(documentText.libraryKey, libraryKey(target)),
        eq(documentText.path, path),
      ),
    )
    .run();
}

/** Marks an unreadable file as failed; its name and notes stay searchable. */
export function markDocumentFailed(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  problem: DocumentProblem,
): Promise<void> {
  const scope = libraryKey(target);
  return changingLibrary(deps.dataDir, target, async () => {
    ensureDocumentTables(deps.db);
    deps.db
      .update(documentText)
      .set({
        status: "failed",
        stage: "failed",
        problem,
        text: sql`CASE WHEN ${documentText.revision} > 0 THEN ${documentText.text} ELSE NULL END`,
        method: sql`CASE WHEN ${documentText.revision} > 0 THEN ${documentText.method} ELSE NULL END`,
        pages: sql`CASE WHEN ${documentText.revision} > 0 THEN ${documentText.pages} ELSE 0 END`,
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

function partyHeaderOf(party: DocumentParty): StoredParty {
  return {
    name: party.name.trim(),
    data: party.data,
    kind: party.kind,
    role: party.role,
    about: party.about?.text ?? null,
  };
}

/** Writes what the reading agent noted into the companion note header. */
export function applyDocumentReading(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  reading: AppliedReading,
): Promise<StoredDocument> {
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
      relations: reading.relations,
      readerMemberId: reading.readerMemberId,
      masker: reading.masker,
    });
    const header: Record<string, unknown> = {
      ...content.header,
      // A title a human gave stays theirs.
      title: stored.titleByHuman ? stored.title : reading.title,
      parties: reading.parties.map(partyHeaderOf),
      type: reading.type,
      date: reading.date ?? content.header.date,
      summary: reading.summary,
      data: reading.data,
      people: linked.people,
      classified_by: reading.readerMemberId,
    };
    await writeDocumentHeader(deps, target, path, { ...content, header });
    recordEvents(
      deps.db,
      libraryKey(target),
      path,
      reading.events,
      reading.text,
    );
    const addedBy = stored.addedBy;
    if (reading.followUp !== null && addedBy !== null) {
      recordFollowUpForReading(deps, target, path, {
        followUp: reading.followUp,
        addedBy,
        readerMemberId: reading.readerMemberId,
        documentDate: reading.date,
      });
    } else if (reading.followUp === null) {
      dropProposedFollowUps(deps.db, target, path);
    }
    return storedDocumentOf(path, { ...content, header });
  });
}

/** Inserts the initial pending row for a newly created document. */
export function insertPendingDocument(
  db: Database,
  scope: string,
  path: string,
  fingerprint: string,
): void {
  db.insert(documentText)
    .values({
      libraryKey: scope,
      path,
      fingerprint,
      status: "pending",
      text: null,
      method: null,
      pages: 0,
      addedAt: new Date(),
      readAt: null,
    })
    .run();
}
