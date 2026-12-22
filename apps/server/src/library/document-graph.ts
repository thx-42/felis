import { documentCategory, type LibraryGraph } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type CardViewer, maySeeCard } from "../people/card-access.ts";
import type { CardRow } from "../people/card-rows.ts";
import {
  type CardDocumentMeta,
  cardDocumentRows,
  cardNeighbourIds,
} from "./document-meta-queries.ts";
import { storedDocumentOf } from "./document-note.ts";
import { documentPeopleOf, workspaceOfLibrary } from "./document-people.ts";
import { refreshDocumentIndex } from "./document-refresh.ts";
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

/** Beyond this many files around a card, they are shown by category. */
const maxDocuments = 6;
/** The small graph stays readable: the rest is one node with its count. */
const maxGroups = 6;
const maxPeople = 8;

type GraphNode = LibraryGraph["nodes"][number];

const groupNode = (id: string, title: string, count: number): GraphNode => ({
  id: `group:${id}`,
  path: null,
  title,
  kind: "group",
  count,
});

function documentNodes(documents: readonly CardDocumentMeta[]): GraphNode[] {
  if (documents.length <= maxDocuments) {
    return documents.map((document) => {
      const title = titleOf(document.path);
      return { id: title, path: document.path, title, kind: "document" };
    });
  }
  const counts = new Map<string, number>();
  for (const document of documents) {
    const category = documentCategory(document.kind);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  const groups = [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const shown = groups.length > maxGroups + 1 ? maxGroups : groups.length;
  const nodes = groups
    .slice(0, shown)
    .map(([category, count]) =>
      groupNode(category === "" ? "none" : `type:${category}`, category, count),
    );
  const rest = groups.slice(shown).reduce((sum, [, count]) => sum + count, 0);
  if (rest > 0) nodes.push(groupNode("other-types", "", rest));
  return nodes;
}

function personNodes(cards: readonly CardRow[]): GraphNode[] {
  const shown = cards.length > maxPeople + 1 ? maxPeople : cards.length;
  const nodes = cards.slice(0, shown).map(
    (row): GraphNode => ({
      id: `person:${row.id}`,
      path: null,
      title: row.name,
      kind: "person",
    }),
  );
  if (cards.length > shown) {
    nodes.push(groupNode("other-people", "", cards.length - shown));
  }
  return nodes;
}

/** The card in the middle, its documents (by category when many) and the cards sharing the most with it. */
export async function cardGraph(
  deps: GraphDeps,
  workspaceId: string,
  viewer: CardViewer,
  center: CardRow,
): Promise<LibraryGraph> {
  await refreshDocumentIndex(deps, workspaceId);
  const byId = new Map(
    deps.db
      .select()
      .from(card)
      .where(eq(card.workspaceId, workspaceId))
      .all()
      .map((row) => [row.id, row]),
  );
  const neighbours = cardNeighbourIds(deps.db, workspaceId, center.id)
    .map((id) => byId.get(id))
    .filter((row) => row !== undefined)
    .filter((row) => maySeeCard(viewer, row));
  const centerId = `person:${center.id}`;
  const around = [
    ...documentNodes(cardDocumentRows(deps.db, workspaceId, center.id)),
    ...personNodes(neighbours),
  ];
  return {
    nodes: [
      { id: centerId, path: null, title: center.name, kind: "person" },
      ...around,
    ],
    edges: around.map((node) => ({ from: centerId, to: node.id })),
  };
}
