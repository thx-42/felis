import type { AddPersonCardFact } from "@felis/shared";
import { newId } from "../db/id.ts";
import { cardFact } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import { askFact } from "./card-questions.ts";
import type { CardRow, FactRow, QuestionRow } from "./card-rows.ts";
import { rejected } from "./fact-review.ts";

export type AddFactResult =
  | { kind: "fact"; row: FactRow }
  | { kind: "question"; row: QuestionRow };

/**
 * A fact that is sure (90 and above) is written; a human's fact, or an
 * agent's at 100, is confirmed without asking (D-315). Below 90, nothing is
 * written: a question goes to the person and admins.
 */
export function addFact(
  actor: CardActor,
  cardRow: CardRow,
  input: AddPersonCardFact,
): AddFactResult {
  if (actor.agent && rejected(actor.db, cardRow.id, input.key, input.value))
    throw new AppError("ALREADY_DECIDED", "api:errors.cardQuestionAnswered");
  if (input.confidence < 90) {
    return { kind: "question", row: askFact(actor, cardRow, input) };
  }
  return writeCardFact(actor, cardRow, input);
}

export function writeCardFact(
  actor: CardActor,
  cardRow: CardRow,
  input: AddPersonCardFact,
): Extract<AddFactResult, { kind: "fact" }> {
  const confirmed = actor.agent === undefined || input.confidence >= 100;
  const row: FactRow = {
    id: newId(),
    cardId: cardRow.id,
    key: input.key,
    value: input.value,
    source: input.source,
    sourceDocPath: input.sourceDocPath ?? null,
    confidence: input.confidence,
    addedByMemberId: actor.memberId,
    addedAt: new Date(),
    confirmed,
  };
  actor.db.insert(cardFact).values(row).run();
  logCardChange(actor, {
    objectId: cardRow.id,
    summaryKey: "factAdded",
    summaryParams: { name: cardRow.name },
    after: {
      key: row.key,
      value: row.value,
      source: row.source,
      confidence: row.confidence,
      confirmed,
    },
  });
  return { kind: "fact", row };
}
