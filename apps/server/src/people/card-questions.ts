import type { AddPersonCardFact, PersonQuestion } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { cardFact, member, personQuestion } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isPeopleAdmin } from "./card-access.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import {
  type CardRow,
  cardInWorkspace,
  type QuestionRow,
  toQuestion,
} from "./card-rows.ts";

const factPayloadSchema = z.object({
  key: z.string().min(1).max(100),
  value: z.string().min(1).max(2_000),
  source: z.string().min(1).max(300),
  sourceDocPath: z.string().max(500).nullable(),
  confidence: z.number().int().min(0).max(100),
  addedByMemberId: z.string().nullable(),
});
type FactPayload = z.infer<typeof factPayloadSchema>;

/** The person's own card if they are a human member, and every admin. */
export function recipientsFor(
  db: Database,
  workspaceId: string,
  cardRow: CardRow,
): string[] {
  const humans = db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), isNull(member.agentId)))
    .all()
    .map((row) => row.id);
  const person =
    cardRow.kind === "member" &&
    cardRow.memberId !== null &&
    humans.includes(cardRow.memberId)
      ? [cardRow.memberId]
      : [];
  const admins = humans.filter((id) => isPeopleAdmin(db, workspaceId, id));
  return [...new Set([...person, ...admins])];
}

/** A doubtful fact writes no fact: it becomes a question for the person and admins. */
export function askFact(
  actor: CardActor,
  cardRow: CardRow,
  input: AddPersonCardFact,
): QuestionRow {
  const locale = workspaceLocale(actor.db, actor.workspaceId);
  const payload: FactPayload = {
    key: input.key,
    value: input.value,
    source: input.source,
    sourceDocPath: input.sourceDocPath ?? null,
    confidence: input.confidence,
    addedByMemberId: actor.memberId,
  };
  const question = translate(locale, "api:people.factQuestion", {
    name: cardRow.name,
    key: input.key,
    value: input.value,
    source: input.source,
    confidence: String(input.confidence),
  });
  const row: QuestionRow = {
    id: newId(),
    workspaceId: actor.workspaceId,
    cardId: cardRow.id,
    kind: "fact",
    payload,
    question,
    recipientIds: recipientsFor(actor.db, actor.workspaceId, cardRow),
    answer: null,
    answeredByMemberId: null,
    askedByMemberId: actor.memberId,
    createdAt: new Date(),
    answeredAt: null,
  };
  actor.db.insert(personQuestion).values(row).run();
  logCardChange(actor, {
    objectType: "personQuestion",
    objectId: row.id,
    summaryKey: "questionAsked",
    summaryParams: { name: cardRow.name },
    after: { question },
  });
  return row;
}

/**
 * Rights can change after a question is asked: a recipient answers only while
 * they would still be asked (their own card, or a current admin).
 */
function stillRecipient(
  db: Database,
  workspaceId: string,
  memberId: string,
  row: QuestionRow,
): boolean {
  if (isPeopleAdmin(db, workspaceId, memberId)) return true;
  if (row.cardId === null) return false;
  const cardRow = cardInWorkspace(db, workspaceId, row.cardId);
  return cardRow.kind === "member" && cardRow.memberId === memberId;
}

/** The open questions this member is a recipient of. */
export function listQuestions(
  db: Database,
  workspaceId: string,
  memberId: string,
): PersonQuestion[] {
  return db
    .select()
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.workspaceId, workspaceId),
        isNull(personQuestion.answer),
      ),
    )
    .orderBy(asc(personQuestion.createdAt), asc(personQuestion.id))
    .all()
    .filter(
      (row) =>
        row.recipientIds.includes(memberId) &&
        stillRecipient(db, workspaceId, memberId, row),
    )
    .map(toQuestion);
}

function writeFactFromAnswer(
  actor: CardActor,
  row: QuestionRow,
  cardRow: CardRow,
  now: Date,
): void {
  const payload = factPayloadSchema.parse(row.payload);
  actor.db
    .insert(cardFact)
    .values({
      id: newId(),
      cardId: cardRow.id,
      key: payload.key,
      value: payload.value,
      source: payload.source,
      sourceDocPath: payload.sourceDocPath,
      confidence: payload.confidence,
      addedByMemberId: payload.addedByMemberId,
      addedAt: now,
      confirmed: true,
    })
    .run();
  logCardChange(actor, {
    objectId: cardRow.id,
    summaryKey: "factAdded",
    summaryParams: { name: cardRow.name },
    after: {
      key: payload.key,
      value: payload.value,
      source: payload.source,
      confidence: payload.confidence,
      confirmed: true,
    },
  });
}

/** The first answer settles the question; a yes writes the confirmed fact. */
export function answerQuestion(
  actor: CardActor,
  questionId: string,
  answer: "yes" | "no",
): PersonQuestion {
  return actor.db.transaction(() => {
    const row = actor.db
      .select()
      .from(personQuestion)
      .where(
        and(
          eq(personQuestion.id, questionId),
          eq(personQuestion.workspaceId, actor.workspaceId),
        ),
      )
      .get();
    if (
      !row?.recipientIds.includes(actor.memberId) ||
      !stillRecipient(actor.db, actor.workspaceId, actor.memberId, row)
    ) {
      throw new AppError("NOT_FOUND", "api:errors.notFound");
    }
    if (row.answer !== null) {
      throw new AppError("ALREADY_DECIDED", "api:errors.cardQuestionAnswered");
    }
    const now = new Date();
    const updated = actor.db
      .update(personQuestion)
      .set({
        answer,
        answeredByMemberId: actor.memberId,
        answeredAt: now,
      })
      .where(
        and(eq(personQuestion.id, questionId), isNull(personQuestion.answer)),
      )
      .run();
    if (updated.changes !== 1) {
      throw new AppError("ALREADY_DECIDED", "api:errors.cardQuestionAnswered");
    }
    const cardRow =
      row.cardId === null
        ? undefined
        : cardInWorkspace(actor.db, actor.workspaceId, row.cardId);
    if (answer === "yes" && row.kind === "fact" && cardRow) {
      writeFactFromAnswer(actor, row, cardRow, now);
    }
    logCardChange(actor, {
      objectType: "personQuestion",
      objectId: row.id,
      summaryKey: "questionAnswered",
      summaryParams: { name: cardRow?.name ?? "" },
      before: { answer: null },
      after: { answer },
    });
    return toQuestion({
      ...row,
      answer,
      answeredByMemberId: actor.memberId,
      answeredAt: now,
    });
  });
}
