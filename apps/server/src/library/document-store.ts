import { createHash } from "node:crypto";
import {
  addDocumentNoteSchema,
  type DocumentDetail,
  type DocumentNote,
  type DocumentSummary,
  documentDetailSchema,
  documentSummarySchema,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { documentText } from "../db/schema.ts";
import { enqueueReading } from "../documents/reading-queue.ts";
import { AppError } from "../errors.ts";
import type { CardViewer } from "../people/card-access.ts";
import { documentNotFound, invalidDocument } from "./document-errors.ts";
import {
  assertDocumentPath,
  assertDocumentSize,
  createDocumentFile,
  readDocumentFile as readRawDocumentFile,
} from "./document-files.ts";
import { forgetDocument, indexDocument } from "./document-index.ts";
import {
  companionContent,
  type StoredDocument,
  storedDocumentOf,
  today,
} from "./document-note.ts";
import {
  classifiedByName,
  documentPeopleOf,
  workspaceOfLibrary,
} from "./document-people.ts";
import { progressOf } from "./document-progress.ts";
import type { DocumentDeps } from "./document-reading-store.ts";
import { commentsOf, memberLabel, nextOf, partiesOf } from "./document-view.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  readNoteContent,
  writeNoteContent,
} from "./note-file.ts";

export { searchDocuments } from "./document-index.ts";
export type { DocumentSource } from "./document-note.ts";
export type { DocumentDeps };

const authorSchema = z.string().min(1).max(200);

async function storedOf(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
): Promise<StoredDocument> {
  try {
    const content = await readNoteContent(deps.dataDir, target, path);
    return storedDocumentOf(path, content);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") {
      throw documentNotFound(path, error);
    }
    throw error;
  }
}

async function detailOf(
  deps: DocumentDeps,
  target: LibraryTarget,
  stored: StoredDocument,
  viewer: CardViewer = "all",
): Promise<DocumentDetail> {
  const scope = libraryKey(target);
  const workspaceId = workspaceOfLibrary(deps.db, target);
  const row = deps.db
    .select({
      status: documentText.status,
      stage: documentText.stage,
      problem: documentText.problem,
      text: documentText.text,
      method: documentText.method,
      pages: documentText.pages,
    })
    .from(documentText)
    .where(
      and(
        eq(documentText.libraryKey, scope),
        eq(documentText.path, stored.path),
      ),
    )
    .get();
  const people = documentPeopleOf(deps.db, workspaceId, stored.people, viewer);
  return documentDetailSchema.parse({
    ...(await summaryFields(deps.db, stored)),
    status: row?.status ?? "pending",
    ...progressOf(target, stored.path, row),
    summary: stored.summary,
    data: stored.data,
    notes: await commentsOf(deps.db, workspaceId, stored.notes),
    parties: partiesOf(stored, people),
    next: nextOf(deps.db, scope, stored.path),
    text: row?.text ?? null,
    read: row?.method ?? null,
    pages: row?.pages ?? 0,
    people,
  });
}

/** What a summary says of the stored file itself, names resolved. */
async function summaryFields(db: DocumentDeps["db"], stored: StoredDocument) {
  return {
    path: stored.path,
    name: stored.name,
    title: stored.title,
    addedBy: await memberLabel(db, stored.addedBy),
    mediaType: stored.mediaType,
    type: stored.type,
    date: stored.date,
    noteCount: stored.notes.length,
    classifiedBy: await classifiedByName(db, stored.classifiedBy),
  };
}

export async function addDocument(
  deps: DocumentDeps,
  target: LibraryTarget,
  file: {
    name: string;
    mediaType: string;
    bytes: Uint8Array;
    source: "upload" | "conversation" | "messaging" | "email";
    addedBy: string | null;
    people?: string[];
  },
): Promise<DocumentDetail> {
  assertDocumentSize(file.bytes);
  const scope = libraryKey(target);
  return changingLibrary(deps.dataDir, target, async () => {
    const created = await createDocumentFile(deps.dataDir, target, {
      name: file.name,
      bytes: file.bytes,
      header: (name) => ({
        file: name,
        media_type: file.mediaType,
        type: null,
        date: today(),
        source: file.source,
        summary: null,
        data: [],
        read: null,
        people: file.people ?? [],
        added_by: file.addedBy,
        classified_by: null,
      }),
    });
    const content = await readNoteContent(deps.dataDir, target, created.path);
    const stored = storedDocumentOf(created.path, content);
    deps.db
      .insert(documentText)
      .values({
        libraryKey: scope,
        path: created.path,
        fingerprint: createHash("sha256").update(file.bytes).digest("hex"),
        status: "pending",
        text: null,
        method: null,
        pages: 0,
        addedAt: new Date(),
        readAt: null,
      })
      .run();
    indexDocument(deps.db, target, stored);
    enqueueReading(deps, target, created.path, stored.addedBy);
    return detailOf(deps, target, stored);
  });
}

export async function readDocument(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  options: { viewer?: CardViewer } = {},
): Promise<DocumentDetail> {
  const safePath = assertDocumentPath(path);
  const stored = await storedOf(deps, target, safePath);
  return detailOf(deps, target, stored, options.viewer ?? "all");
}

export async function noteDocument(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
  note: { body: string; by: string },
  options: { viewer?: CardViewer } = {},
): Promise<DocumentDetail> {
  const safePath = assertDocumentPath(path);
  const body = addDocumentNoteSchema.safeParse({ body: note.body });
  if (!body.success) {
    throw invalidDocument(
      "documentNoteInvalid",
      { path: safePath },
      body.error,
    );
  }
  const author = authorSchema.safeParse(note.by);
  if (!author.success) {
    throw invalidDocument(
      "documentNoteInvalid",
      { path: safePath },
      author.error,
    );
  }
  return changingLibrary(deps.dataDir, target, async () => {
    const content = await readNoteContent(deps.dataDir, target, safePath);
    const stored = storedDocumentOf(safePath, content);
    const entry: DocumentNote = {
      body: body.data.body,
      by: author.data,
      at: new Date().toISOString(),
    };
    const notes = [...stored.notes, entry];
    await writeNoteContent(
      libraryRoot(deps.dataDir, target),
      safePath,
      companionContent(content.header, notes),
    );
    const updated: StoredDocument = { ...stored, notes };
    indexDocument(deps.db, target, updated);
    return detailOf(deps, target, updated, options.viewer ?? "all");
  });
}

export async function listDocuments(
  deps: DocumentDeps,
  target: LibraryTarget,
  options: { viewer?: CardViewer } = {},
): Promise<DocumentSummary[]> {
  const scope = libraryKey(target);
  const workspaceId = workspaceOfLibrary(deps.db, target);
  const viewer = options.viewer ?? "all";
  const rows = deps.db
    .select({
      path: documentText.path,
      status: documentText.status,
      stage: documentText.stage,
      problem: documentText.problem,
    })
    .from(documentText)
    .where(eq(documentText.libraryKey, scope))
    .orderBy(asc(documentText.path))
    .all();
  const summaries: DocumentSummary[] = [];
  for (const row of rows) {
    let stored: StoredDocument;
    try {
      stored = await storedOf(deps, target, row.path);
    } catch (error) {
      if (error instanceof AppError && error.code === "DOCUMENT_NOT_FOUND") {
        // Its note was removed outside felis: its text must not be found.
        forgetDocument(deps.db, target, row.path);
        continue;
      }
      throw error;
    }
    summaries.push(
      documentSummarySchema.parse({
        ...(await summaryFields(deps.db, stored)),
        status: row.status,
        ...progressOf(target, stored.path, row),
        people: documentPeopleOf(deps.db, workspaceId, stored.people, viewer),
      }),
    );
  }
  return summaries;
}

export async function readDocumentFile(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
): Promise<{ bytes: Uint8Array; name: string; mediaType: string }> {
  return readRawDocumentFile(deps.dataDir, target, path);
}
