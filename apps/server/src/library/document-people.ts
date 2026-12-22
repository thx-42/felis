import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type {
  DocumentPerson,
  PersonCardDocument,
  SetDocumentPeople,
} from "@felis/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { agent, card, documentText } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type CardViewer, maySeeCard } from "../people/card-access.ts";
import { assertDocumentPath } from "./document-files.ts";
import { writeDocumentHeader } from "./document-index.ts";
import { type StoredDocument, storedDocumentOf } from "./document-note.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  isNotFound,
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  readNoteContent,
} from "./note-file.ts";

export type DocumentDeps = { db: Database; dataDir: string };

/** The workspace a library belongs to: its id, or the agent's home. */
export function workspaceOfLibrary(
  db: Database,
  target: LibraryTarget,
): string {
  if (typeof target === "string") return target;
  if (target.kind === "workspace") return target.id;
  const row = db
    .select({ workspaceId: agent.workspaceId })
    .from(agent)
    .where(eq(agent.id, target.id))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.workspaceNotFound");
  return row.workspaceId;
}

/** The linked cards this human reader may see, in link order. */
export function documentPeopleOf(
  db: Database,
  workspaceId: string,
  ids: readonly string[],
  viewer: CardViewer,
): DocumentPerson[] {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const rows = db
    .select()
    .from(card)
    .where(and(eq(card.workspaceId, workspaceId), inArray(card.id, unique)))
    .all();
  const byId = new Map(rows.map((row) => [row.id, row]));
  const people: DocumentPerson[] = [];
  for (const id of unique) {
    const row = byId.get(id);
    if (row && maySeeCard(viewer, row)) {
      people.push({ cardId: row.id, name: row.name, kind: row.kind });
    }
  }
  return people;
}

async function documentPathsOf(
  db: Database,
  dataDir: string,
  target: LibraryTarget,
): Promise<string[]> {
  const indexed = db
    .select({ path: documentText.path })
    .from(documentText)
    .where(eq(documentText.libraryKey, libraryKey(target)))
    .orderBy(asc(documentText.path))
    .all()
    .map((row) => row.path);
  const root = libraryRoot(dataDir, target);
  const directory = join(root, "documents");
  let names: string[] = [];
  try {
    const entries = await readdir(directory);
    const entrySet = new Set(entries);
    // Only treat `<name>.md` as a companion note when the raw file `<name>` exists.
    names = entries
      .filter((name) => name.endsWith(".md") && entrySet.has(name.slice(0, -3)))
      .map((name) => `documents/${name.slice(0, -3)}`);
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  return [...new Set([...indexed, ...names])].sort();
}

/** Every readable document of one library, sorted by path. */
export async function listStoredDocuments(
  deps: DocumentDeps,
  target: LibraryTarget,
): Promise<StoredDocument[]> {
  const documents: StoredDocument[] = [];
  for (const path of await documentPathsOf(deps.db, deps.dataDir, target)) {
    try {
      const content = await readNoteContent(deps.dataDir, target, path);
      documents.push(storedDocumentOf(path, content));
    } catch (error) {
      if (error instanceof AppError && error.code === "NOTE_NOT_FOUND")
        continue;
      throw error;
    }
  }
  return documents;
}

/** The workspace library's documents linked to one card. */
export async function documentsOfCard(
  deps: DocumentDeps,
  workspaceId: string,
  cardId: string,
): Promise<PersonCardDocument[]> {
  const documents = await listStoredDocuments(deps, workspaceId);
  return documents
    .filter((document) => document.people.includes(cardId))
    .map((document) => ({
      path: document.path,
      name: document.name,
      type: document.type,
      date: document.date,
    }));
}

/** Manually fixes the people of a document: only cards the reader sees. */
/** Links the reader cannot see are not theirs to remove: they stay. */
const hiddenLinks = (db: Database, ids: string[], viewer: CardViewer) =>
  ids.filter((id) => {
    const row = db.select().from(card).where(eq(card.id, id)).get();
    return row !== undefined && !maySeeCard(viewer, row);
  });

export { classifiedByName } from "./agent-name.ts";

export async function setDocumentPeople(
  deps: DocumentDeps,
  target: LibraryTarget,
  input: SetDocumentPeople,
  context: {
    viewer: CardViewer;
    memberId: string;
    masker: Masker;
  },
): Promise<void> {
  const path = assertDocumentPath(input.path);
  const workspaceId = workspaceOfLibrary(deps.db, target);
  const people = [...new Set(input.people)];
  return changingLibrary(deps.dataDir, target, async () => {
    for (const cardId of people) {
      const row = deps.db
        .select()
        .from(card)
        .where(and(eq(card.id, cardId), eq(card.workspaceId, workspaceId)))
        .get();
      if (!row || !maySeeCard(context.viewer, row)) {
        throw new AppError(
          "INVALID_REQUEST",
          "library:errors.documentPeopleInvalid",
          { params: { path } },
        );
      }
    }
    const content = await readNoteContent(deps.dataDir, target, path);
    const stored = storedDocumentOf(path, content);
    const kept = hiddenLinks(deps.db, stored.people, context.viewer);
    const header = {
      ...content.header,
      people: [...new Set([...kept, ...people])],
    };
    await writeDocumentHeader(deps, target, path, { ...content, header });
    recordChange(deps.db, context.masker, {
      workspaceId,
      kind: "library",
      objectType: "document",
      objectId: path,
      summaryKey: "documentPeopleSet",
      summaryParams: { path, name: stored.name },
      after: { people },
      agentMemberId: null,
      forMemberId: context.memberId,
      allowedBy: null,
    });
  });
}

/** One more card linked to a document, if the document is still there. */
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
    await writeDocumentHeader(deps, target, path, { ...content, header });
  });
}

function sameIds(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((id, i) => id === right[i]);
}

async function rewriteLibraryDocuments(
  deps: DocumentDeps,
  target: LibraryTarget,
  transform: (ids: string[]) => string[],
): Promise<void> {
  await changingLibrary(deps.dataDir, target, async () => {
    for (const path of await documentPathsOf(deps.db, deps.dataDir, target)) {
      let content: Awaited<ReturnType<typeof readNoteContent>>;
      try {
        content = await readNoteContent(deps.dataDir, target, path);
      } catch (error) {
        if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") {
          continue;
        }
        throw error;
      }
      const stored = storedDocumentOf(path, content);
      const next = [...new Set(transform(stored.people))];
      if (sameIds(next, stored.people)) continue;
      const header = { ...content.header, people: next };
      await writeDocumentHeader(deps, target, path, { ...content, header });
    }
  });
}

async function librariesOfWorkspace(
  db: Database,
  workspaceId: string,
): Promise<LibraryTarget[]> {
  const agents = db
    .select({ id: agent.id })
    .from(agent)
    .where(eq(agent.workspaceId, workspaceId))
    .all();
  return [
    workspaceId,
    ...agents.map((row) => ({ kind: "agent" as const, id: row.id })),
  ];
}

/** A merged card's id leaves every document header of the workspace. */
export async function replaceCardInDocuments(
  deps: DocumentDeps,
  workspaceId: string,
  fromId: string,
  intoId: string,
): Promise<void> {
  for (const target of await librariesOfWorkspace(deps.db, workspaceId)) {
    await rewriteLibraryDocuments(deps, target, (ids) =>
      ids.map((id) => (id === fromId ? intoId : id)),
    );
  }
}

/** A deleted card leaves every document header of the workspace. */
export async function removeCardFromDocuments(
  deps: DocumentDeps,
  workspaceId: string,
  cardId: string,
): Promise<void> {
  for (const target of await librariesOfWorkspace(deps.db, workspaceId)) {
    await rewriteLibraryDocuments(deps, target, (ids) =>
      ids.filter((id) => id !== cardId),
    );
  }
}
