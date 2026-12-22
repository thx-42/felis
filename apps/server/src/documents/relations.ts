import type { DocumentParty } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { newId } from "../db/id.ts";
import { cardFact, documentRelation, personQuestion } from "../db/schema.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { maySeeCard, viewerOf } from "../people/card-access.ts";
import { writeCardFact } from "../people/card-facts.ts";
import type { CardActor } from "../people/card-log.ts";
import { libraryThreshold } from "../people/confidence.ts";
import { askFact } from "../people/fact-question.ts";
import { rejected } from "../people/fact-review.ts";
import { alreadyKnownOrAsked, humanUploader } from "../people/party-about.ts";
import { sameWords } from "../people/same-name.ts";
import { fold } from "./fold.ts";
import { isKinTie, oriented } from "./relations-kin.ts";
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

// Only retire machine proposals. Human answers and confirmed facts survive a retry.
function retireProposals(actor: CardActor, path: string) {
  const { db, workspaceId } = actor;
  const where = and(
    eq(documentRelation.libraryKey, workspaceId),
    eq(documentRelation.path, path),
  );
  for (const row of db.select().from(documentRelation).where(where).all()) {
    if (row.factId)
      db.delete(cardFact)
        .where(and(eq(cardFact.id, row.factId), eq(cardFact.confirmed, false)))
        .run();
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
  retireProposals(actor, doc.path);
  if (!doc.addedBy) return;
  const viewer = viewerOf(actor.db, actor.workspaceId, doc.addedBy);
  const agent = { ...actor, agent: {} };
  const threshold = libraryThreshold(actor.db, actor.workspaceId);
  const ties = knownTies(actor);
  for (const link of strongest(resolvedRelations(relations, parties, cards))) {
    const tie = oriented(actor, link, parties, cards);
    if (!tie) continue;
    const { item, row, others } = tie;
    if (!maySeeCard(viewer, row)) continue;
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
    if (item.confidence >= threshold) ties.settle(row.id, others, item);
    const proposal = doubtful
      ? {
          questionId: askFact(
            agent,
            row,
            input,
            humanUploader(actor, doc.addedBy),
          ).id,
        }
      : { factId: writeCardFact(agent, row, input, threshold).row.id };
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
