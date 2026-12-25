import type { AddPersonCardFact } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  cardFact,
  documentRelation,
  member,
  personQuestion,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isPeopleAdmin } from "./card-access.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import type { CardRow, QuestionRow } from "./card-rows.ts";

export const factPayloadSchema = z.object({
  key: z.string().min(1).max(100),
  value: z.string().min(1).max(2_000),
  source: z.string().min(1).max(300),
  sourceDocPath: z.string().max(500).nullable(),
  confidence: z.number().int().min(0).max(100),
  addedByMemberId: z.string().nullable(),
  /** Who brought the document: asked, and heard, even without the card (D-306). */
  broughtBy: z.array(z.string()).optional(),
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

/**
 * A doubtful fact writes no fact: it becomes a question for the person and
 * admins, and whoever else knows (the one who brought the document, D-306).
 */
export function askFact(
  actor: CardActor,
  cardRow: CardRow,
  input: AddPersonCardFact,
  alsoAsk: readonly string[] = [],
): QuestionRow {
  const locale = workspaceLocale(actor.db, actor.workspaceId);
  const payload: FactPayload = {
    key: input.key,
    value: input.value,
    source: input.source,
    sourceDocPath: input.sourceDocPath ?? null,
    confidence: input.confidence,
    addedByMemberId: actor.memberId,
    broughtBy: [...alsoAsk],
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
    recipientIds: [
      ...new Set([
        ...recipientsFor(actor.db, actor.workspaceId, cardRow),
        ...alsoAsk,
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

/** A confirmed fact question writes the fact on its card. */
export function writeFactFromAnswer(
  actor: CardActor,
  row: QuestionRow,
  cardRow: CardRow,
  now: Date,
): void {
  const payload = factPayloadSchema.parse(row.payload);
  const factId = newId();
  actor.db
    .insert(cardFact)
    .values({
      id: factId,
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
  actor.db
    .update(documentRelation)
    .set({ factId, questionId: null })
    .where(
      and(
        eq(documentRelation.questionId, row.id),
        eq(documentRelation.libraryKey, actor.workspaceId),
      ),
    )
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
