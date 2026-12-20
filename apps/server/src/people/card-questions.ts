import type { DocumentParty, PersonQuestion } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { personQuestion } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { isPeopleAdmin, maySeeCard } from "./card-access.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import {
  type CardRow,
  cardInWorkspace,
  type QuestionRow,
  toQuestion,
} from "./card-rows.ts";
import {
  factPayloadSchema,
  recipientsFor,
  writeFactFromAnswer,
} from "./fact-question.ts";
import { rememberRejection } from "./fact-review.ts";
import { settleFinding } from "./finding-state.ts";
import {
  applyMatchAnswer,
  linkMatchDocument,
  type MatchPayload,
  matchPayloadSchema,
  readMatchDocument,
} from "./match-answer.ts";
import type { MatchReason } from "./name-match.ts";

export { askFact, recipientsFor } from "./fact-question.ts";

const reasonKeys: Record<MatchReason, TextKey> = {
  sameName: "api:people.reasons.sameName",
  wordOrder: "api:people.reasons.wordOrder",
  initial: "api:people.reasons.initial",
  oneLetter: "api:people.reasons.oneLetter",
  sameEmail: "api:people.reasons.sameEmail",
  samePhone: "api:people.reasons.samePhone",
  sameSiren: "api:people.reasons.sameSiren",
  sameAddress: "api:people.reasons.sameAddress",
};

function openMatchQuestion(
  db: Database,
  workspaceId: string,
  cardId: string,
  payload: MatchPayload,
): QuestionRow | undefined {
  const rows = db
    .select()
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.workspaceId, workspaceId),
        eq(personQuestion.cardId, cardId),
        eq(personQuestion.kind, "match"),
        isNull(personQuestion.answer),
      ),
    )
    .all();
  return rows.find((row) => {
    const parsed = matchPayloadSchema.safeParse(row.payload);
    return (
      parsed.success &&
      parsed.data.libraryKey === payload.libraryKey &&
      parsed.data.path === payload.path &&
      parsed.data.party.name === payload.party.name
    );
  });
}

/** A doubtful name match writes no link: it asks the person and admins. */
export function askMatch(
  actor: CardActor,
  cardRow: CardRow,
  input: {
    name: string;
    libraryKey: string;
    path: string;
    file: MatchPayload["file"];
    party: DocumentParty;
    reasons: readonly MatchReason[];
    confidence: number;
  },
): QuestionRow {
  const payload: MatchPayload = {
    libraryKey: input.libraryKey,
    path: input.path,
    file: input.file,
    party: input.party,
    confidence: input.confidence,
  };
  const existing = openMatchQuestion(
    actor.db,
    actor.workspaceId,
    cardRow.id,
    payload,
  );
  if (existing) return existing;
  const locale = workspaceLocale(actor.db, actor.workspaceId);
  const reasons = input.reasons
    .map((reason) => translate(locale, reasonKeys[reason]))
    .join(", ");
  const question = translate(locale, "api:people.matchQuestion", {
    name: input.name,
    card: cardRow.name,
    reasons,
  });
  const row: QuestionRow = {
    id: newId(),
    workspaceId: actor.workspaceId,
    cardId: cardRow.id,
    kind: "match",
    payload,
    question,
    recipientIds: [
      ...new Set([
        ...recipientsFor(actor.db, actor.workspaceId, cardRow),
        ...(cardRow.ownerMemberId === input.file.addedBy && input.file.addedBy
          ? [input.file.addedBy]
          : []),
      ]),
    ],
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
 * they still have access to the card.
 */
export function stillRecipient(
  db: Database,
  workspaceId: string,
  memberId: string,
  row: QuestionRow,
): boolean {
  if (isPeopleAdmin(db, workspaceId, memberId)) return true;
  if (row.cardId === null) return false;
  const cardRow = cardInWorkspace(db, workspaceId, row.cardId);
  return maySeeCard({ memberId }, cardRow);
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

function openQuestion(actor: CardActor, questionId: string): QuestionRow {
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
  return row;
}

function settleAnswer(
  actor: CardActor,
  questionId: string,
  answer: "yes" | "no",
  options: {
    now: Date;
    payload: MatchPayload | null;
    document: StoredDocument | null;
  },
): { row: QuestionRow; link: string | null } {
  const { now, payload, document } = options;
  return actor.db.transaction(() => {
    const row = openQuestion(actor, questionId);
    const updated = actor.db
      .update(personQuestion)
      .set({ answer, answeredByMemberId: actor.memberId, answeredAt: now })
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
    if (answer === "no" && row.kind === "fact" && cardRow)
      rememberRejection(
        actor.db,
        cardRow.id,
        factPayloadSchema.parse(row.payload),
      );
    settleFinding(actor.db, row.id, answer === "yes");
    const link = applyMatchAnswer(
      actor,
      row,
      cardRow,
      answer,
      now,
      payload,
      document,
    );
    logCardChange(actor, {
      objectType: "personQuestion",
      objectId: row.id,
      summaryKey: "questionAnswered",
      summaryParams: { name: cardRow?.name ?? "" },
      before: { answer: null },
      after: { answer },
    });
    return { row, link };
  });
}

/** The first answer settles the question; it applies the fact or match too. */
export async function answerQuestion(
  actor: CardActor,
  questionId: string,
  answer: "yes" | "no",
): Promise<PersonQuestion> {
  const checked = openQuestion(actor, questionId);
  const payload =
    checked.kind === "match" ? matchPayloadSchema.parse(checked.payload) : null;
  const document = await readMatchDocument(actor, payload);
  const now = new Date();
  const settled = settleAnswer(actor, questionId, answer, {
    now,
    payload,
    document,
  });
  await linkMatchDocument(actor, payload, settled.link);
  return toQuestion({
    ...settled.row,
    answer,
    answeredByMemberId: actor.memberId,
    answeredAt: now,
  });
}
