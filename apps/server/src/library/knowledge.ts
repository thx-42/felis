import { type Entity, type Knowledge, knowledgeSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { cardFact, documentRelation } from "../db/schema.ts";
import type { CardViewer } from "../people/card-access.ts";
import { listCircles } from "../people/card-store.ts";
import { indexDocument } from "./document-index.ts";
import { type DocumentDeps, documentPeopleOf } from "./document-people.ts";
import { partiesOf } from "./document-view.ts";
import { type Indexed, indexedCards, indexedFiles } from "./knowledge-index.ts";
import { changingLibrary } from "./library-lock.ts";
import { addObjectLinks } from "./object-links.ts";
import { listStoredDocuments } from "./stored-documents.ts";

export function entityKey(entity: Entity) {
  return `${entity.kind}:${entity.value}`;
}

function householdName({ node, item }: Mention) {
  if (item.family !== undefined) return item.family;
  const people = node.values.filter((v) => v.kind === "name");
  if (people.length !== 1) return;
  if (
    node.kind === "file" &&
    new Set(node.values.filter((v) => v.kind === "address").map((v) => v.value))
      .size > 1
  )
    return;
  return people[0]?.family;
}

type Mention = { node: Indexed; item: Entity };
function connect(
  graph: Knowledge,
  id: string,
  mentions: Mention[],
  path?: string,
) {
  const first = mentions[0];
  if (!first || mentions.length < 2) return;
  const { kind, label } = first.item;
  if (["money", "date", "name", "company"].includes(kind)) return;
  graph.nodes.push({ id, kind: "value", label });
  const center = path ? mentions.find((m) => m.node.id === path) : undefined;
  if (path && !center) return;
  for (const [index, { node, item }] of mentions.entries()) {
    graph.edges.push({
      from: node.id,
      to: id,
      kind,
      label: null,
      confirmed: item.confirmed ?? true,
      evidence: item.label,
      sources: [item.source],
      confidence: item.confidence ?? 100,
    });
    // Dense values already connect every document through their shared node.
    if (center?.node.id === node.id || (!center && mentions.length > 6))
      continue;
    for (const other of center ? [center] : mentions.slice(0, index)) {
      const family =
        kind === "address" ? householdName({ node, item }) : undefined;
      const household = family && family === householdName(other);
      // A file does not belong to a household: it already hangs on the address.
      if (household && (node.kind === "file" || other.node.kind === "file"))
        continue;
      graph.edges.push({
        from: other.node.id,
        to: node.id,
        kind: household ? "household" : kind,
        label: null,
        confirmed:
          !household &&
          item.confirmed !== false &&
          other.item.confirmed !== false,
        evidence: label,
        sources: [other.item.source, item.source],
        confidence: Math.min(
          household ? 85 : 100,
          item.confidence ?? 100,
          other.item.confidence ?? 100,
        ),
      });
    }
  }
}

function graphOf(
  nodes: Indexed[],
  edges: Knowledge["edges"],
  memberId: string,
  path?: string,
) {
  const graph: Knowledge = {
    circles: [],
    nodes: nodes.map((node) => ({
      id: node.id,
      circleId: node.circleId,
      label: node.label,
      kind: node.kind,
      ...(node.memberId === memberId ? { self: true as const } : {}),
    })),
    edges,
  };
  const groups = new Map<string, Mention[]>();
  for (const node of nodes) {
    const unique = new Map<string, Entity>();
    for (const item of node.values) {
      const key = entityKey(item);
      if (!unique.has(key) || item.family) unique.set(key, item);
    }
    for (const [key, item] of unique) {
      if (!item.value) continue;
      const group = groups.get(key) ?? [];
      group.push({ node, item });
      groups.set(key, group);
    }
  }
  for (const [key, mentions] of groups) connect(graph, key, mentions, path);
  return graph;
}

export function knowledge(
  deps: DocumentDeps,
  workspace: string,
  viewer: CardViewer,
  memberId: string,
  path: string | undefined,
  rebuild: boolean,
) {
  return changingLibrary(deps.dataDir, workspace, async () => {
    const docs = await listStoredDocuments(deps, workspace);
    const files = indexedFiles(deps.db, workspace);
    const nodes = indexedCards(deps.db, workspace, viewer, rebuild && !path);
    const visible = new Set(nodes.map((n) => n.id));
    const edges: Knowledge["edges"] = [];
    const paths = new Set(docs.map((doc) => doc.path));
    edges.push(...relationEdges(deps, workspace, visible, paths));
    let changed = false;
    for (const doc of docs) {
      if (!files.has(doc.path) || (rebuild && (!path || path === doc.path))) {
        indexDocument(deps.db, workspace, doc);
        changed = true;
      }
      const people = documentPeopleOf(deps.db, workspace, doc.people, viewer);
      for (const { cardId: id, role } of partiesOf(doc, people))
        if (id && visible.has(id))
          edges.push({
            from: doc.path,
            to: id,
            kind: "party",
            label: role,
            confirmed: true,
            evidence: doc.name,
            sources: [doc.path],
            confidence: 100,
          });
    }
    const current = changed ? indexedFiles(deps.db, workspace) : files;
    for (const doc of docs)
      nodes.push({
        id: doc.path,
        label: doc.title ?? doc.name,
        kind: "file",
        values: current.get(doc.path) ?? [],
      });
    addObjectLinks(deps.db, workspace, nodes, docs);
    const graph = graphOf(nodes, edges, memberId, path);
    if (path) {
      graph.edges = graph.edges.filter((e) => e.from === path || e.to === path);
      const ids = new Set(graph.edges.flatMap((e) => [e.from, e.to]));
      graph.nodes = graph.nodes.filter((n) => ids.has(n.id) || n.id === path);
    }
    const used = new Set(graph.nodes.map((n) => n.circleId));
    graph.circles = listCircles(deps.db, workspace)
      .filter((c) => used.has(c.id))
      .map(({ id, name }) => ({ id, name }));
    return knowledgeSchema.parse(graph);
  });
}

function relationEdges(
  deps: DocumentDeps,
  workspace: string,
  visible: Set<string>,
  paths: Set<string>,
) {
  const edges: Knowledge["edges"] = [];
  const relations = deps.db
    .select({ path: documentRelation.path, fact: cardFact })
    .from(documentRelation)
    .innerJoin(cardFact, eq(documentRelation.factId, cardFact.id))
    .where(eq(documentRelation.libraryKey, workspace))
    .all();
  for (const { path: source, fact } of relations) {
    if (paths.has(source) && visible.has(fact.cardId))
      edges.push({
        from: source,
        to: fact.cardId,
        kind: "relation",
        label: null,
        confirmed: fact.confirmed,
        evidence: `${fact.key} — ${fact.value}`,
        sources: [source, fact.id],
        confidence: fact.confidence,
      });
  }
  return edges;
}
