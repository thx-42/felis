import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import {
  addDocumentNoteSchema,
  type DocumentDetail,
  type DocumentNote,
  type DocumentSummary,
  documentDetailSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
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
  listIndexedDocumentRows,
  peopleByPath,
  summaryFromIndexedRow,
} from "./document-meta-queries.ts";
import {
  type StoredDocument,
  serializeDocumentNotes,
  storedDocumentOf,
  today,
} from "./document-note.ts";
import {
  classifiedByName,
  documentPeopleOf,
  workspaceOfLibrary,
} from "./document-people.ts";
import { progressOf } from "./document-progress.ts";
import {
  type DocumentDeps,
  insertPendingDocument,
} from "./document-reading-store.ts";
import { refreshDocumentIndex } from "./document-refresh.ts";
import { commentsOf, memberLabel, nextOf, partiesOf } from "./document-view.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  readNoteContent,
  serializeNoteContent,
  writeNoteContent,
} from "./note-file.ts";

export type { DocumentSource } from "./document-note.ts";
export { searchDocuments } from "./document-search.ts";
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
    let stored: StoredDocument;
    try {
      const content = await readNoteContent(deps.dataDir, target, created.path);
      stored = storedDocumentOf(created.path, content);
      insertPendingDocument(
        deps.db,
        scope,
        created.path,
        createHash("sha256").update(file.bytes).digest("hex"),
      );
      indexDocument(deps.db, target, stored);
    } catch (error) {
      try {
        await rm(created.rawPath, { force: true });
        await rm(`${created.rawPath}.md`, { force: true });
        forgetDocument(deps.db, target, created.path);
      } catch (cleanupError) {
        throw new AggregateError([error, cleanupError]);
      }
      throw error;
    }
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
  const checked = addDocumentNoteSchema.safeParse({ body: note.body });
  if (!checked.success) {
    throw invalidDocument(
      "documentNoteInvalid",
      { path: safePath },
      checked.error,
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
      body: checked.data.body,
      by: author.data,
      at: new Date().toISOString(),
    };
    // Added after what is there, words written by hand included.
    const body = [content.body.trimEnd(), serializeDocumentNotes([entry])]
      .filter(Boolean)
      .join("\n\n");
    await writeNoteContent(
      libraryRoot(deps.dataDir, target),
      safePath,
      serializeNoteContent(content.header, body),
    );
    const updated: StoredDocument = {
      ...stored,
      notes: [...stored.notes, entry],
    };
    indexDocument(deps.db, target, updated);
    return detailOf(deps, target, updated, options.viewer ?? "all");
  });
}

export async function listDocuments(
  deps: DocumentDeps,
  target: LibraryTarget,
  options: { viewer?: CardViewer } = {},
): Promise<DocumentSummary[]> {
  await refreshDocumentIndex(deps, target);
  const scope = libraryKey(target);
  const people = peopleByPath(
    deps.db,
    scope,
    workspaceOfLibrary(deps.db, target),
    options.viewer ?? "all",
  );
  const rows = listIndexedDocumentRows(deps.db, scope);
  const names = new Map<string | null, string | null>([[null, null]]);
  for (const id of rows.flatMap((row) => [row.classified_by, row.added_by])) {
    if (!names.has(id)) names.set(id, await memberLabel(deps.db, id));
  }
  return rows.map((row) =>
    summaryFromIndexedRow(
      row,
      people.get(row.path) ?? [],
      {
        classifiedBy: names.get(row.classified_by) ?? null,
        addedBy: names.get(row.added_by) ?? null,
      },
      progressOf(target, row.path, row).position,
    ),
  );
}

export async function readDocumentFile(
  deps: DocumentDeps,
  target: LibraryTarget,
  path: string,
): Promise<{ bytes: Uint8Array; name: string; mediaType: string }> {
  return readRawDocumentFile(deps.dataDir, target, path);
}
