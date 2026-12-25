import type { DocumentParty } from "@felis/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { card, cardAlias, cardFact } from "../db/schema.ts";
import { isPeopleAdmin } from "./card-access.ts";
import type { CardActor } from "./card-log.ts";
import type { CardRow } from "./card-rows.ts";
import { ensureDefaultCircle } from "./card-store.ts";
import { backedThreshold, libraryThreshold } from "./confidence.ts";
import { rejected } from "./fact-review.ts";
import { settleFinding } from "./finding-state.ts";
import { identifiesCard, saysNothing } from "./unsure-fact.ts";

export type CardMatch = { id: string; name: string };

function priorFact(
  db: Database,
  cardId: string,
  key: string,
  value: string,
): string | undefined {
  return db
    .select({ id: cardFact.id })
    .from(cardFact)
    .where(
      and(
        eq(cardFact.cardId, cardId),
        eq(cardFact.key, key),
        eq(cardFact.value, value),
      ),
    )
    .get()?.id;
}

export function factMissing(
  db: Database,
  cardId: string,
  key: string,
  value: string,
): boolean {
  return priorFact(db, cardId, key, value) === undefined;
}

export function addPartyFacts(
  db: Database,
  { id: cardId, workspaceId }: CardRow,
  data: DocumentParty["data"],
  source: { name: string; path: string; at: Date; libraryKey?: string },
): void {
  if (!data.length) return;
  const threshold = libraryThreshold(db, workspaceId);
  for (const item of data) {
    const confidence = item.confidence ?? 0;
    if (rejected(db, cardId, item.key, item.value)) continue;
    const existing = priorFact(db, cardId, item.key, item.value);
    const id = existing ?? newId();
    const read = item.confidence !== undefined;
    if (read && confidence < threshold && saysNothing(item)) continue;
    const verified =
      read &&
      (confidence >= threshold ||
        (confidence >= backedThreshold(threshold) && !identifiesCard(item)));
    if (existing && verified) {
      const sure = db
        .update(cardFact)
        .set({ confirmed: true })
        .where(and(eq(cardFact.id, id), eq(cardFact.confirmed, false)))
        .run();
      if (sure.changes) settleFinding(db, id, true);
    }
    if (!existing) {
      db.insert(cardFact)
        .values({
          id,
          cardId,
          key: item.key,
          value: item.value,
          source: source.name,
          sourceDocPath: source.path,
          confidence,
          addedByMemberId: null,
          addedAt: source.at,
          confirmed: verified,
        })
        .run();
    }
    if (source.libraryKey) {
      db.run(sql`INSERT INTO party_observation (
          library_key, path, fact_id, location, label, confidence, verified, active
        )
        SELECT ${source.libraryKey}, ${source.path}, ${id}, ${item.where}, ${source.name}, ${confidence}, ${Number(verified)}, 1
        WHERE EXISTS (
          SELECT 1 FROM document_text
          WHERE library_key = ${source.libraryKey} AND path = ${source.path}
        )
        AND (${Number(!existing)} = 1 OR EXISTS (
          SELECT 1 FROM party_observation WHERE fact_id = ${id}
        ))
        ON CONFLICT(library_key, path, fact_id) DO UPDATE SET
          active = 1,
          location = excluded.location,
          label = excluded.label,
          confidence = excluded.confidence,
          verified = excluded.verified`);
    }
  }
}

export function addCardAlias(
  db: Database,
  cardId: string,
  name: string,
  confirmed: boolean,
): void {
  const insert = db.insert(cardAlias).values({ cardId, name, confirmed });
  if (confirmed) {
    insert
      .onConflictDoUpdate({
        target: [cardAlias.cardId, cardAlias.name],
        set: { confirmed: true },
      })
      .run();
    return;
  }
  insert.onConflictDoNothing().run();
}

export function createPartyCard(
  db: Database,
  actor: CardActor,
  party: Pick<DocumentParty, "kind">,
  input: {
    name: string;
    owner: string | null;
    originDocPath: string;
    readerMemberId: string;
    at: Date;
  },
): CardRow {
  const circle = ensureDefaultCircle(actor);
  const ownerMemberId =
    input.owner !== null && !isPeopleAdmin(db, actor.workspaceId, input.owner)
      ? input.owner
      : null;
  const row: CardRow = {
    id: newId(),
    workspaceId: actor.workspaceId,
    kind: party.kind,
    memberId: null,
    circleId: circle.id,
    name: input.name,
    status: "provisional",
    ownerMemberId,
    originDocPath: input.originDocPath,
    createdByMemberId: input.readerMemberId,
    createdAt: input.at,
  };
  db.insert(card).values(row).run();
  return row;
}
