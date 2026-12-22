import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardAlias, cardFact, personQuestion } from "../db/schema.ts";
import { readerOf } from "../people/card-merge.ts";
import type { CardRow } from "../people/card-rows.ts";
import { matchPayloadSchema } from "../people/match-payload.ts";
export type PartyCandidate = {
  row: CardRow;
  names: string[];
  facts: { key: string; value: string }[];
  pending: string[];
};

/** The names each card is currently being asked about. */
function pendingNames(db: Database, workspaceId: string) {
  const byCard = new Map<string, string[]>();
  const open = db
    .select({ cardId: personQuestion.cardId, payload: personQuestion.payload })
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.workspaceId, workspaceId),
        eq(personQuestion.kind, "match"),
        isNull(personQuestion.answer),
      ),
    )
    .all();
  for (const row of open) {
    const parsed = matchPayloadSchema.safeParse(row.payload);
    if (!row.cardId || !parsed.success) continue;
    const names = byCard.get(row.cardId) ?? [];
    names.push(parsed.data.party.name);
    byCard.set(row.cardId, names);
  }
  return byCard;
}

export function partyCandidates(
  db: Database,
  workspaceId: string,
  owner: string | null,
): PartyCandidate[] {
  const rows = db
    .select()
    .from(card)
    .where(eq(card.workspaceId, workspaceId))
    .orderBy(asc(card.createdAt), asc(card.id))
    .all()
    .filter((row) => {
      const reader = readerOf(row);
      return reader === null || reader === owner;
    });
  const pending = pendingNames(db, workspaceId);
  const candidates = new Map<string, PartyCandidate>();
  for (const row of rows)
    candidates.set(row.id, {
      row,
      names: [row.name],
      facts: [],
      pending: pending.get(row.id) ?? [],
    });
  const aliases = db
    .select({ id: cardAlias.cardId, name: cardAlias.name })
    .from(cardAlias)
    .innerJoin(card, eq(card.id, cardAlias.cardId))
    .where(
      and(eq(card.workspaceId, workspaceId), eq(cardAlias.confirmed, true)),
    )
    .orderBy(asc(cardAlias.name))
    .all();
  for (const alias of aliases) candidates.get(alias.id)?.names.push(alias.name);
  const facts = db
    .select({ id: cardFact.cardId, key: cardFact.key, value: cardFact.value })
    .from(cardFact)
    .innerJoin(card, eq(card.id, cardFact.cardId))
    .where(and(eq(card.workspaceId, workspaceId), eq(cardFact.confirmed, true)))
    .orderBy(asc(cardFact.id))
    .all();
  for (const { id, key, value } of facts)
    candidates.get(id)?.facts.push({ key, value });
  return [...candidates.values()];
}
