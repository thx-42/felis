import type { AddPersonCardFact } from "@felis/shared";
import { newId } from "../db/id.ts";
import { cardFact } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import { askFact } from "./card-questions.ts";
import type { CardRow, FactRow, QuestionRow } from "./card-rows.ts";
import { libraryThreshold } from "./confidence.ts";
import { rejected } from "./fact-review.ts";

export type AddFactResult =
  | { kind: "fact"; row: FactRow }
  | { kind: "question"; row: QuestionRow };

export function addFact(
  actor: CardActor,
  cardRow: CardRow,
  input: AddPersonCardFact,
): AddFactResult {
  if (actor.agent && rejected(actor.db, cardRow.id, input.key, input.value))
    throw new AppError("ALREADY_DECIDED", "api:errors.cardQuestionAnswered");
  const threshold = actor.agent
    ? libraryThreshold(actor.db, actor.workspaceId)
    : 90;
  if (input.confidence < Math.min(90, threshold)) {
    return { kind: "question", row: askFact(actor, cardRow, input) };
  }
  return writeCardFact(actor, cardRow, input, threshold);
}

export function writeCardFact(
  actor: CardActor,
  cardRow: CardRow,
  input: AddPersonCardFact,
  threshold: number,
): Extract<AddFactResult, { kind: "fact" }> {
  const confirmed = actor.agent === undefined || input.confidence >= threshold;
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
