import type { LibraryGraph } from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type CardViewer, maySeeCard } from "../people/card-access.ts";
import type { CardRow } from "../people/card-rows.ts";
import { storedDocumentOf } from "./document-note.ts";
import {
  documentPeopleOf,
  listStoredDocuments,
  workspaceOfLibrary,
} from "./document-people.ts";
import { type LibraryTarget, readNoteContent, titleOf } from "./note-file.ts";

export type GraphDeps = { db: Database; dataDir: string };

async function readDocumentContent(
  deps: GraphDeps,
  target: LibraryTarget,
  path: string,
) {
  try {
    const content = await readNoteContent(deps.dataDir, target, path);
    return { path, content };
  } catch (error) {
    if (
      error instanceof AppError &&
      error.code === "NOTE_NOT_FOUND" &&
      path.endsWith(".md")
    ) {
      const stripped = path.slice(0, -3);
      const content = await readNoteContent(deps.dataDir, target, stripped);
      return { path: stripped, content };
    }
    throw error;
  }
}

/** The document in the middle, its visible people around. */
export async function documentGraph(
  deps: GraphDeps,
  target: LibraryTarget,
  path: string,
  viewer: CardViewer,
): Promise<LibraryGraph> {
  const resolved = await readDocumentContent(deps, target, path);
  const document = storedDocumentOf(resolved.path, resolved.content);
  const workspaceId = workspaceOfLibrary(deps.db, target);
  const people = documentPeopleOf(
    deps.db,
    workspaceId,
    document.people,
    viewer,
  );
  const title = titleOf(resolved.path);
  const centerId = title;
  return {
    nodes: [
      { id: centerId, path: resolved.path, title, kind: "document" },
      ...people.map((person) => ({
        id: `person:${person.cardId}`,
        path: null,
        title: person.name,
        kind: "person" as const,
      })),
    ],
    edges: people.map((person) => ({
      from: centerId,
      to: `person:${person.cardId}`,
    })),
  };
}

/** The card in the middle, its documents and the cards sharing one. */
export async function cardGraph(
  deps: GraphDeps,
  workspaceId: string,
  viewer: CardViewer,
  center: CardRow,
): Promise<LibraryGraph> {
  const documents = await listStoredDocuments(deps, workspaceId);
  const centerDocs = documents.filter((document) =>
    document.people.includes(center.id),
  );
  const centerPaths = new Set(centerDocs.map((document) => document.path));
  const cards = deps.db
    .select()
    .from(card)
    .where(eq(card.workspaceId, workspaceId))
    .orderBy(asc(card.name), asc(card.id))
    .all();
  const neighbours = cards.filter((row) => {
    if (row.id === center.id || !maySeeCard(viewer, row)) return false;
    return documents.some(
      (document) =>
        centerPaths.has(document.path) && document.people.includes(row.id),
    );
  });
  const centerId = `person:${center.id}`;
  const docNodes = centerDocs.map((document) => {
    const title = titleOf(document.path);
    return {
      id: title,
      path: document.path,
      title,
      kind: "document" as const,
    };
  });
  const personNodes = neighbours.map((row) => ({
    id: `person:${row.id}`,
    path: null,
    title: row.name,
    kind: "person" as const,
  }));
  return {
    nodes: [
      { id: centerId, path: null, title: center.name, kind: "person" },
      ...docNodes,
      ...personNodes,
    ],
    edges: [
      ...docNodes.map((node) => ({ from: centerId, to: node.id })),
      ...personNodes.map((node) => ({ from: centerId, to: node.id })),
    ],
  };
}
