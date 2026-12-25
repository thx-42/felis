import type { Entity } from "@felis/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardFact, documentText } from "../db/schema.ts";
import { entities, fold } from "../documents/entities.ts";
import {
  type Field,
  objectClues,
  textFields,
  token,
} from "../documents/object-clues.ts";
import { freeClues, openField, passages } from "../documents/open-clues.ts";
import type { StoredDocument } from "./document-note.ts";
import type { Indexed } from "./knowledge-index.ts";

type Clue = NonNullable<ReturnType<typeof openField>>;
/** `origins`: the files, or the hand-written facts, it was read in. */
type Group = Clue & {
  nodes: Set<Indexed>;
  origins: Set<string>;
  field?: Field;
};

const pointKinds = ["phone", "email", "address", "identifier", "reference"];

/** The phone, address or number a field states, when the map has a point for it. */
function pointOf(
  { key, value }: Field,
  known: Map<string, Entity>,
): Entity | undefined {
  const found = entities(value, "", key).filter((one) =>
    pointKinds.includes(one.kind),
  );
  // A SIRET also gives its SIREN, right after it.
  const [first, ...rest] = found;
  if (first)
    return rest.every((one) => one.label === first.label) ? first : undefined;
  const same =
    known.get(`reference:${fold(value)}`) ??
    known.get(`identifier:${value.replace(/[ .-]/g, "").toUpperCase()}`);
  if (same) return same;
  // « 14 avenue des Lilas » is the one such address the map knows in full.
  const [street] = entities(`${value} 00000`, "");
  if (street?.kind !== "address") return;
  const start = `address:${street.value.slice(0, -5)}`;
  const full = [...known.keys()].filter((one) => one.startsWith(start));
  return full.length === 1 ? known.get(full[0] ?? "") : undefined;
}

function collect(
  groups: Map<string, Group>,
  node: Indexed,
  text: string,
  fields: Field[],
  origin: string,
) {
  for (const [value, label] of objectClues(text, fields))
    node.values.push({ kind: "identifier", value, label, source: node.id });
  function add(clue: Clue | undefined, field?: Field) {
    if (!clue) return;
    const group = groups.get(clue.id) ?? {
      ...clue,
      nodes: new Set<Indexed>(),
      origins: new Set<string>(),
    };
    group.nodes.add(node);
    group.origins.add(origin);
    if (field) group.field ??= field;
    if (clue.phrase && !group.phrase) Object.assign(group, clue);
    groups.set(group.id, group);
  }
  for (const field of fields) add(openField(field), field);
  for (const clue of freeClues(text)) add(clue);
}

// A literal phrase, never an FTS operator supplied by a document. Only visible sources can join.
function mentions(
  db: Database,
  workspace: string,
  visible: Map<string, Indexed>,
  group: Group,
) {
  if (!group.phrase) return;
  const expression = `{name notes text} : "${group.phrase}"`;
  for (const hit of db.all<{ path: string }>(
    sql`SELECT path FROM document_fts WHERE library_key=${workspace} AND document_fts MATCH ${expression} LIMIT 41`,
  )) {
    const node = visible.get(hit.path);
    if (node?.kind !== "file") continue;
    group.nodes.add(node);
    group.origins.add(node.id);
  }
}

export function addObjectLinks(
  db: Database,
  workspace: string,
  nodes: Indexed[],
  input: readonly StoredDocument[] | string,
) {
  const visible = new Map(nodes.map((n) => [n.id, n]));
  const groups = new Map<string, Group>();
  if (typeof input !== "string")
    collectFiles(db, workspace, input, visible, groups);
  for (const fact of db
    .select({
      id: cardFact.cardId,
      key: cardFact.key,
      value: cardFact.value,
      origin: sql<string>`coalesce(${cardFact.sourceDocPath}, ${cardFact.id})`,
    })
    .from(cardFact)
    .innerJoin(card, eq(card.id, cardFact.cardId))
    .where(and(eq(card.workspaceId, workspace), eq(cardFact.confirmed, true)))
    .all()) {
    const node = visible.get(fact.id);
    // A tie's value is the reader's own sentence, quoting its file: no clue.
    if (!node || fact.key.includes(" · ")) continue;
    const text = `${fact.key}: ${fact.value}`;
    collect(groups, node, text, [fact], fact.origin);
  }
  const known = new Map(
    nodes.flatMap((n) => n.values.map((v) => [`${v.kind}:${v.value}`, v])),
  );
  const words = typeof input === "string" ? ` ${fold(input)} ` : "";
  const keys = new Set<string>();
  if (typeof input === "string") {
    for (const field of textFields(input)) {
      const clue = openField(field);
      if (clue) keys.add(clue.id);
    }
    for (const clue of freeClues(input)) keys.add(clue.id);
  }
  for (const group of groups.values()) {
    if (typeof input === "string") {
      if (
        !keys.has(group.id) &&
        !(group.phrase && words.includes(` ${group.phrase} `))
      )
        continue;
      keys.add(group.id);
    } else {
      mentions(db, workspace, visible, group);
      // A card and the one file it was filled from: they are linked already.
      if (group.origins.size < 2) continue;
      if (group.nodes.size < 2 || group.nodes.size > 40) continue;
    }
    const point =
      typeof input !== "string" && group.field
        ? pointOf(group.field, known)
        : undefined;
    const { kind, value, label } = point ?? {
      kind: "reference" as const,
      value: group.id,
      label: group.label,
    };
    for (const node of group.nodes)
      if (!node.values.some((v) => v.kind === kind && v.value === value))
        node.values.push({ kind, value, label, source: node.id });
  }
  return keys;
}

function collectFiles(
  db: Database,
  workspace: string,
  docs: readonly StoredDocument[],
  visible: Map<string, Indexed>,
  groups: Map<string, Group>,
) {
  const read = db
    .select({ text: documentText.text })
    .from(documentText)
    .where(
      and(
        eq(documentText.libraryKey, workspace),
        eq(documentText.path, sql.placeholder("path")),
      ),
    )
    .prepare();
  const fragments = new Map<string, Group>();
  for (const doc of docs) {
    const node = visible.get(doc.path);
    if (!node) continue;
    const text = [
      read.get({ path: doc.path })?.text,
      doc.name,
      doc.title,
      ...doc.notes.map((n) => n.body),
    ]
      .filter(Boolean)
      .join("\n");
    const fields = [
      ...doc.data,
      ...doc.parties.flatMap((p) => p.data ?? []),
      ...textFields(text),
    ];
    collect(groups, node, text, fields, node.id);
    for (const [key, label] of passages(text)) {
      const group = fragments.get(key) ?? {
        label,
        nodes: new Set<Indexed>(),
        origins: new Set<string>(),
        phrase: "",
        id: "",
      };
      group.nodes.add(node);
      group.origins.add(node.id);
      fragments.set(key, group);
    }
  }
  // Suppress template text and keep one excerpt for identical sets of sources.
  const selected = new Map<string, Group>();
  for (const [key, group] of fragments) {
    if (
      group.nodes.size < 2 ||
      group.nodes.size > Math.max(2, docs.length / 10)
    )
      continue;
    const sources = JSON.stringify([...group.nodes].map((n) => n.id));
    if ((selected.get(sources)?.label.length ?? 0) >= group.label.length)
      continue;
    group.id = token("passage", key);
    selected.set(sources, group);
  }
  for (const group of selected.values()) {
    groups.set(group.id, group);
  }
}
