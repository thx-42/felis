import type { DocumentParty } from "@felis/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { newId } from "../db/id.ts";
import { cardFact, documentRelation, personQuestion } from "../db/schema.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { viewerOf } from "../people/card-access.ts";
import { writeCardFact } from "../people/card-facts.ts";
import type { CardActor } from "../people/card-log.ts";
import { backedThreshold, libraryThreshold } from "../people/confidence.ts";
import { askFact } from "../people/fact-question.ts";
import { rejected } from "../people/fact-review.ts";
import { alreadyKnownOrAsked, humanUploader } from "../people/party-about.ts";
import { sameWords } from "../people/same-name.ts";
import { fold } from "./fold.ts";
import { isKinTie, kinBacked, oriented } from "./relations-kin.ts";
import { aboutAnother, claimsIdentity, knownTies } from "./relations-known.ts";
import { betweenParties } from "./relations-party.ts";

/** Index of the only party whose normalized name matches, or -1 when absent or ambiguous. */
export function uniquePartyIndex(
  parties: readonly { name: string }[],
  name: string,
): number {
  const wanted = fold(name);
  if (!wanted) return -1;
  let found = -1;
  for (const [index, party] of parties.entries()) {
    if (fold(party.name) !== wanted) continue;
    if (found !== -1) return -1;
    found = index;
  }
  return found;
}

/** Relations whose party exists in this document, resolving old links without partyId by unique normalized name. */
export function resolvedRelations(
  relations: readonly Relation[],
  parties: readonly { name: string }[],
  cards: readonly Set<string>[],
): Relation[] {
  return relations.flatMap((item) => {
    if (item.partyId === undefined) {
      const index = uniquePartyIndex(parties, item.party);
      const party = index === -1 ? undefined : parties[index];
      if (!party || cards[index]?.has(item.cardId)) return [];
      return [{ ...item, party: party.name, partyId: index + 1 }];
    }
    const index = item.partyId - 1;
    if (parties[index]?.name !== item.party || cards[index]?.has(item.cardId))
      return [];
    return [item];
  });
}

const minRelationConfidence = 60;

export const relationSchema = z.object({
  partyId: z.number().int().positive().optional(),
  party: z.string().min(1).max(200),
  /** The other side: another party of the file, whose card may not exist yet… */
  toPartyId: z.number().int().positive().optional(),
  toParty: z.string().min(1).max(200).optional(),
  /** …or a card the file does not name. Empty until the other party has one. */
  cardId: z.string().max(100),
  relation: z.string().min(1).max(60),
  evidence: z.string().min(1).max(500),
  confidence: z.number().int().min(0).max(100),
});
export type Relation = z.infer<typeof relationSchema>;

// Only retire what the machine proposed, or kept below the threshold. Human
// answers and sure facts survive a retry.
function retireProposals(actor: CardActor, path: string, threshold: number) {
  const { db, workspaceId } = actor;
  const where = and(
    eq(documentRelation.libraryKey, workspaceId),
    eq(documentRelation.path, path),
  );
  for (const row of db.select().from(documentRelation).where(where).all()) {
    if (row.factId)
      db.run(sql`DELETE FROM card_fact WHERE id = ${row.factId} AND (
        confirmed = 0 OR (
          confidence < ${threshold} AND human_review = 0 AND NOT EXISTS (
            SELECT 1 FROM person_question q
            WHERE q.card_id = card_fact.card_id AND q.answer = 'yes'
              AND json_extract(q.payload, '$.key') = card_fact.key
          )
        )
      )`);
    if (row.questionId)
      db.delete(personQuestion)
        .where(
          and(
            eq(personQuestion.id, row.questionId),
            isNull(personQuestion.answer),
          ),
        )
        .run();
  }
}

/** With cards the file does not name, and with its own parties: a school has its pupil, both parents and its head. */
const maxRelationsPerParty = { card: 2, party: 5 };

/**
 * A party tied to many cards at once comes from a list (co-owners, attendees),
 * not from real links. A mother of three is one: family ties do not count.
 */
export function strongest(relations: readonly Relation[]): Relation[] {
  const seen = new Map<string, number>();
  return [...relations]
    .sort(
      (a, b) =>
        b.confidence - a.confidence ||
        a.party.localeCompare(b.party) ||
        a.cardId.localeCompare(b.cardId),
    )
    .filter((item) => {
      if (isKinTie(item.relation)) return true;
      const side = item.toParty ? "party" : "card";
      const key = `${side}:${item.partyId ?? fold(item.party)}`;
      const count = seen.get(key) ?? 0;
      seen.set(key, count + 1);
      return count < maxRelationsPerParty[side];
    });
}

/**
 * Whether a tie is kept without asking. A supplier or an employer read a little
 * unsurely harms nobody; a relative does, unless the two cards back it (D-419).
 */
function keptAlone(
  { db }: CardActor,
  row: { id: string; name: string },
  others: ReadonlySet<string>,
  item: Relation,
  threshold: number,
): boolean {
  if (item.confidence >= threshold) return true;
  if (item.confidence < backedThreshold(threshold)) return false;
  if (!isKinTie(item.relation)) return true;
  const factsOf = (id: string) =>
    db.select().from(cardFact).where(eq(cardFact.cardId, id)).all();
  return kinBacked(
    item.relation,
    { name: row.name, facts: factsOf(row.id) },
    { name: item.party, facts: [...others].flatMap(factsOf) },
  );
}

export function noteRelations(
  actor: CardActor,
  doc: StoredDocument,
  relations: Relation[],
  parties: readonly Pick<DocumentParty, "name" | "kind" | "data">[],
  { cards, sure }: Record<"cards" | "sure", Set<string>[]>,
) {
  // Another party's evidence, or « the same one »: that is no tie.
  relations = betweenParties(relations, parties, sure).filter(
    (item) => !claimsIdentity(item.relation) && !aboutAnother(item, parties),
  );
  const threshold = libraryThreshold(actor.db, actor.workspaceId);
  retireProposals(actor, doc.path, threshold);
  if (!doc.addedBy) return;
  const viewer = viewerOf(actor.db, actor.workspaceId, doc.addedBy);
  const agent = { ...actor, agent: {} };
  const ties = knownTies(actor);
  const placed = strongest(
    resolvedRelations(relations, parties, cards),
  ).flatMap((link) => oriented(actor, viewer, link, parties, { cards, sure }));
  for (const { item, row, others } of placed) {
    // Below this, the reading itself doubts: it is not worth a question.
    if (item.confidence < minRelationConfidence) continue;
    // « BABOU CHRISTOPHE » about M. BABOU Christophe is no relation at all.
    if (sameWords(item.party, row.name)) continue;
    const key = `${item.relation} · ${item.party}`.slice(0, 100);
    const input = {
      key,
      value: `${item.party} — ${item.evidence}`,
      source: doc.name,
      sourceDocPath: doc.path,
      confidence: item.confidence,
    };
    if (
      rejected(actor.db, row.id, key, input.value) ||
      alreadyKnownOrAsked(actor, row.id, key)
    )
      continue;
    const doubtful = item.confidence < Math.min(80, threshold);
    if (ties.covers(row.id, others, item, doubtful)) continue;
    const kept = keptAlone(actor, row, others, item, threshold);
    if (kept && !doubtful) ties.settle(row.id, others, item);
    const needed = kept ? Math.min(threshold, item.confidence) : threshold;
    const proposal =
      doubtful && !kept
        ? {
            questionId: askFact(
              agent,
              row,
              input,
              humanUploader(actor, doc.addedBy),
            ).id,
          }
        : { factId: writeCardFact(agent, row, input, needed).row.id };
    actor.db
      .insert(documentRelation)
      .values({
        id: newId(),
        libraryKey: actor.workspaceId,
        path: doc.path,
        ...proposal,
      })
      .run();
    ties.propose(row.id, others);
  }
}
