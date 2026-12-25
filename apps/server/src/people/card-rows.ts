import {
  type Circle,
  circleSchema,
  type PersonCardDetail,
  type PersonCardDocument,
  type PersonCardFact,
  type PersonCardQuestion,
  type PersonCardSummary,
  type PersonQuestion,
  personCardDetailSchema,
  personCardFactSchema,
  personCardNoteSchema,
  personCardQuestionSchema,
  personCardSummarySchema,
  personQuestionSchema,
  type z,
} from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  card,
  cardAlias,
  cardFact,
  cardName,
  cardNote,
  type circle,
  personQuestion,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { documentsOfCard } from "../library/document-people.ts";
import { type CardViewer, maySeeCard } from "./card-access.ts";
import { conflictsOfCard } from "./card-conflicts.ts";
import { factPayloadSchema } from "./fact-question.ts";
import { matchPayloadSchema } from "./match-payload.ts";

export type CardRow = typeof card.$inferSelect;
export type CircleRow = typeof circle.$inferSelect;
export type FactRow = typeof cardFact.$inferSelect;
export type NoteRow = typeof cardNote.$inferSelect;
export type QuestionRow = typeof personQuestion.$inferSelect;
export type PersonCardNote = z.infer<typeof personCardNoteSchema>;

export function toCircle(row: CircleRow): Circle {
  return circleSchema.parse({
    id: row.id,
    name: row.name,
    position: row.position,
  });
}

export function toSummary(row: CardRow): PersonCardSummary {
  return personCardSummarySchema.parse({
    id: row.id,
    kind: row.kind,
    name: row.name,
    circleId: row.circleId,
    status: row.status,
    memberId: row.memberId,
    originDocPath: row.originDocPath,
    createdByMemberId: row.createdByMemberId,
    createdAt: row.createdAt.toISOString(),
  });
}

function toFact(row: FactRow): PersonCardFact {
  return personCardFactSchema.parse({
    id: row.id,
    key: row.key,
    value: row.value,
    source: row.source,
    sourceDocPath: row.sourceDocPath,
    confidence: row.confidence,
    addedByMemberId: row.addedByMemberId,
    addedAt: row.addedAt.toISOString(),
    confirmed: row.confirmed,
  });
}

function toNote(row: NoteRow): PersonCardNote {
  return personCardNoteSchema.parse({
    id: row.id,
    body: row.body,
    authorMemberId: row.authorMemberId,
    at: row.at.toISOString(),
  });
}

function confidenceOf(row: QuestionRow): number | null {
  if (row.kind === "fact") {
    const parsed = factPayloadSchema.safeParse(row.payload);
    return parsed.success ? parsed.data.confidence : null;
  }
  const parsed = matchPayloadSchema.safeParse(row.payload);
  return parsed.success ? (parsed.data.confidence ?? null) : null;
}

function toOpenQuestion(row: QuestionRow): PersonCardQuestion {
  return personCardQuestionSchema.parse({
    id: row.id,
    kind: row.kind,
    question: row.question,
    confidence: confidenceOf(row),
  });
}

export function toQuestion(row: QuestionRow): PersonQuestion {
  return personQuestionSchema.parse({
    id: row.id,
    cardId: row.cardId,
    kind: row.kind,
    question: row.question,
    answer: row.answer,
    answeredByMemberId: row.answeredByMemberId,
    createdAt: row.createdAt.toISOString(),
  });
}

/** The whole card: its facts, notes, names by audience and other names. */
export function cardDetail(
  db: Database,
  row: CardRow,
  documents: PersonCardDocument[] = [],
): PersonCardDetail {
  const facts = db
    .select()
    .from(cardFact)
    .where(eq(cardFact.cardId, row.id))
    .orderBy(asc(cardFact.addedAt), asc(cardFact.id))
    .all();
  const notes = db
    .select()
    .from(cardNote)
    .where(eq(cardNote.cardId, row.id))
    .orderBy(asc(cardNote.at), asc(cardNote.id))
    .all();
  const names = db
    .select()
    .from(cardName)
    .where(eq(cardName.cardId, row.id))
    .orderBy(asc(cardName.audience))
    .all();
  const aliases = db
    .select()
    .from(cardAlias)
    .where(eq(cardAlias.cardId, row.id))
    .orderBy(asc(cardAlias.name))
    .all();
  const questions = db
    .select()
    .from(personQuestion)
    .where(
      and(eq(personQuestion.cardId, row.id), isNull(personQuestion.answer)),
    )
    .orderBy(asc(personQuestion.createdAt), asc(personQuestion.id))
    .all();
  return personCardDetailSchema.parse({
    ...toSummary(row),
    facts: facts.map(toFact),
    notes: notes.map(toNote),
    names: names.map((one) => ({
      audience: one.audience,
      value: one.value,
    })),
    aliases: aliases.map((one) => ({
      name: one.name,
      confirmed: one.confirmed,
    })),
    documents,
    questions: questions.map(toOpenQuestion),
    conflicts: conflictsOfCard(db, row.id),
  });
}

/** The card with the workspace library documents linked to it. */
export async function cardDetailWithDocuments(
  deps: { db: Database; dataDir: string },
  row: CardRow,
): Promise<PersonCardDetail> {
  const documents = await documentsOfCard(deps, row.workspaceId, row.id);
  return cardDetail(deps.db, row, documents);
}

export function cardInWorkspace(
  db: Database,
  workspaceId: string,
  id: string,
): CardRow {
  const row = db
    .select()
    .from(card)
    .where(and(eq(card.id, id), eq(card.workspaceId, workspaceId)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row;
}

/** One card this viewer may see; a hidden card is not there (D-299). */
export function visibleCard(
  db: Database,
  viewer: CardViewer,
  workspaceId: string,
  id: string,
): CardRow {
  const row = db
    .select()
    .from(card)
    .where(and(eq(card.id, id), eq(card.workspaceId, workspaceId)))
    .get();
  if (!row || !maySeeCard(viewer, row)) {
    throw new AppError("NOT_FOUND", "api:errors.notFound");
  }
  return row;
}
