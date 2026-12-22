import { type Entity, entitySchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  card,
  cardEntities,
  cardFact,
  documentEntities,
} from "../db/schema.ts";
import { entities, named } from "../documents/entities.ts";
import { indexTerms } from "../documents/lookup.ts";
import { type CardViewer, maySeeCard } from "../people/card-access.ts";
import type { StoredDocument } from "./document-note.ts";

export function indexEntities(
  db: Database,
  libraryKey: string,
  doc: StoredDocument,
  text: string,
) {
  const values = entities(text, doc.path);
  for (const party of doc.parties) {
    const name = named(party.name, party.kind === "company", doc.path);
    values.push({ ...name, role: party.role });
    for (const item of party.data ?? [])
      values.push(
        ...entities(item.value, `${doc.path} ${item.where}`, item.key).map(
          (item) => ({ ...item, family: name.family ?? "" }),
        ),
      );
  }
  for (const item of doc.data)
    values.push(...entities(item.value, `${doc.path} ${item.where}`, item.key));
  db.insert(documentEntities)
    .values({ libraryKey, path: doc.path, entities: values })
    .onConflictDoUpdate({
      target: [documentEntities.libraryKey, documentEntities.path],
      set: { entities: values },
    })
    .run();
  indexTerms(db, libraryKey, doc.path, values);
}

export type Indexed = {
  id: string;
  label: string;
  kind: "file" | "person" | "company";
  values: Entity[];
  circleId?: string;
  memberId?: string | null;
};

export function indexedCards(
  db: Database,
  workspace: string,
  viewer: CardViewer,
  rebuild = false,
): Indexed[] {
  // One query for every card and its cached entities: this runs for each file
  // read, over every card of the workspace.
  const rows = db
    .select({ row: card, cached: cardEntities })
    .from(card)
    .leftJoin(cardEntities, eq(cardEntities.cardId, card.id))
    .where(eq(card.workspaceId, workspace))
    .orderBy(card.id)
    .all();
  return rows
    .filter(({ row }) => maySeeCard(viewer, row))
    .map(({ row, cached }) => {
      let values: Entity[];
      if (cached && !rebuild)
        values = entitySchema.array().parse(cached.entities);
      else {
        const facts = db
          .select()
          .from(cardFact)
          .where(eq(cardFact.cardId, row.id))
          .all();
        values = [
          named(row.name, row.kind === "company", row.id),
          ...facts.flatMap((fact) =>
            entities(fact.value, fact.id, fact.key).map((value) => ({
              ...value,
              confirmed: fact.confirmed,
              confidence: fact.confidence,
            })),
          ),
        ];
        db.insert(cardEntities)
          .values({ cardId: row.id, entities: values })
          .onConflictDoUpdate({
            target: cardEntities.cardId,
            set: { entities: values },
          })
          .run();
      }
      return {
        id: row.id,
        label: row.name,
        kind: row.kind === "company" ? "company" : "person",
        values,
        circleId: row.circleId,
        memberId: row.memberId,
      };
    });
}

export function indexedFiles(db: Database, scope: string) {
  return new Map(
    db
      .select()
      .from(documentEntities)
      .where(eq(documentEntities.libraryKey, scope))
      .all()
      .map((row) => [row.path, entitySchema.array().parse(row.entities)]),
  );
}
