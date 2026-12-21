import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardFact, documentText } from "../db/schema.ts";
import { objectClues } from "../documents/object-clues.ts";
import type { Indexed } from "./knowledge-index.ts";

// Never store financial fingerprints in the shared index. Stream one source at a time.
export function addObjectLinks(
  db: Database,
  workspace: string,
  nodes: Indexed[],
  cardsOnly = false,
) {
  const visible = new Map(nodes.map((n) => [n.id, n]));
  const add = (id: string, text: string) => {
    const node = visible.get(id);
    if (!node) return;
    for (const [value, label] of objectClues(text))
      node.values.push({ kind: "identifier", value, label, source: id });
  };
  if (!cardsOnly) {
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
    for (const node of nodes) {
      if (node.kind !== "file") continue;
      const text = read.get({ path: node.id })?.text;
      if (text) add(node.id, text);
    }
  }
  for (const fact of db
    .select({ id: cardFact.cardId, key: cardFact.key, value: cardFact.value })
    .from(cardFact)
    .innerJoin(card, eq(card.id, cardFact.cardId))
    .where(and(eq(card.workspaceId, workspace), eq(cardFact.confirmed, true)))
    .all()) {
    if (visible.has(fact.id)) add(fact.id, `${fact.key}: ${fact.value}`);
  }
}
