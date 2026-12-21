import { rm } from "node:fs/promises";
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
  documentPreamble,
  type StoredDocument,
  storedDocumentOf,
  today,
} from "./document-note.ts";
import {
  classifiedByName,
  documentPeopleOf,
  workspaceOfLibrary,
} from "./document-people.ts";
import {
  type DocumentDeps,
  insertPendingDocument,
} from "./document-reading-store.ts";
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
  return documentDetailSchema.parse({
    path: stored.path,
    name: stored.name,
    mediaType: stored.mediaType,
    type: stored.type,
    date: stored.date,
    status: row?.status ?? "pending",
    noteCount: stored.notes.length,
    summary: stored.summary,
    data: stored.data,
    notes: stored.notes,
    text: row?.text ?? null,
    read: row?.method ?? null,
    pages: row?.pages ?? 0,
    people: documentPeopleOf(deps.db, workspaceId, stored.people, viewer),
    classifiedBy: await classifiedByName(deps.db, stored.classifiedBy),
  });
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
      insertPendingDocument(deps.db, scope, created.path);
      indexDocument(deps.db, target, stored);
    } catch (error) {
      await rm(created.rawPath, { force: true }).catch(() => {});
      await rm(`${created.rawPath}.md`, { force: true }).catch(() => {});
      throw error;
    }
    enqueueReading(deps, target, created.path);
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
      companionContent(content.header, notes, documentPreamble(content.body)),
    );
    const updated: StoredDocument = { ...stored, notes };
    indexDocument(deps.db, target, updated);
    return detailOf(deps, target, updated, options.viewer ?? "all");
  });
}

type ListRow = { path: string; status: string };
export async function listDocuments(
  deps: DocumentDeps,
  target: LibraryTarget,
  options: { viewer?: CardViewer } = {},
): Promise<DocumentSummary[]> {
  const scope = libraryKey(target);
  const workspaceId = workspaceOfLibrary(deps.db, target);
  const viewer = options.viewer ?? "all";
  const agentNames = new Map<string, string | null>();
  const nameOf = async (memberId: string | null) => {
    if (memberId === null) return null;
    if (!agentNames.has(memberId)) {
      agentNames.set(memberId, await classifiedByName(deps.db, memberId));
    }
    return agentNames.get(memberId) ?? null;
  };
  const rows: ListRow[] = deps.db
    .select({ path: documentText.path, status: documentText.status })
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
        path: stored.path,
        name: stored.name,
        mediaType: stored.mediaType,
        type: stored.type,
        date: stored.date,
        status: row.status,
        noteCount: stored.notes.length,
        people: documentPeopleOf(deps.db, workspaceId, stored.people, viewer),
        classifiedBy: await nameOf(stored.classifiedBy),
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
