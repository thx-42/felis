import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { newId } from "../db/id.ts";
import {
  card,
  cardFact,
  documentRelation,
  personQuestion,
} from "../db/schema.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { maySeeCard, viewerOf } from "../people/card-access.ts";
import { writeCardFact } from "../people/card-facts.ts";
import type { CardActor } from "../people/card-log.ts";
import { libraryThreshold } from "../people/confidence.ts";
import { askFact } from "../people/fact-question.ts";
import { rejected } from "../people/fact-review.ts";
import { parseName } from "../people/name-parse.ts";
import { alreadyKnownOrAsked, humanUploader } from "../people/party-about.ts";

/** « BABOU CHRISTOPHE » about M. BABOU Christophe is no relation at all. */
function sameWords(left: string, right: string): boolean {
  const words = (name: string) =>
    new Set(parseName(name).people.flatMap((one) => one.words));
  const a = words(left);
  const b = words(right);
  return a.size > 0 && a.size === b.size && [...a].every((w) => b.has(w));
}

const minRelationConfidence = 60;

export const relationSchema = z.object({
  party: z.string().min(1).max(200),
  cardId: z.string().min(1).max(100),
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

export function noteRelations(
  actor: CardActor,
  doc: StoredDocument,
  relations: Relation[],
) {
  retireProposals(actor, doc.path);
  if (!doc.addedBy) return;
  const viewer = viewerOf(actor.db, actor.workspaceId, doc.addedBy);
  const agent = { ...actor, agent: {} };
  const threshold = libraryThreshold(actor.db, actor.workspaceId);
  for (const item of relations) {
    const row = actor.db
      .select()
      .from(card)
      .where(
        and(eq(card.workspaceId, actor.workspaceId), eq(card.id, item.cardId)),
      )
      .get();
    if (!row || !maySeeCard(viewer, row)) continue;
    // Below this, the reading itself doubts: it is not worth a question.
    if (item.confidence < minRelationConfidence) continue;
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
    const proposal =
      item.confidence < Math.min(80, threshold)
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
  }
}
