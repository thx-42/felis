import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { personQuestion } from "../db/schema.ts";
import { fold } from "../documents/fold.ts";
import type { CardActor } from "./card-log.ts";
import { cardInWorkspace, type QuestionRow } from "./card-rows.ts";
import {
  applyMatchAnswer,
  linkMatchDocument,
  type MatchPayload,
  type MatchTarget,
  matchPayloadSchema,
  readMatchDocument,
} from "./match-answer.ts";
import { parseName } from "./name-parse.ts";

/** « M. DELMAS PIERRE » and « DELMAS Pierre » are one person to ask about. */
function samePerson(left: string, right: string): boolean {
  const key = (name: string) =>
    parseName(name)
      .people.flatMap((one) => one.words)
      .sort()
      .join(" ") || fold(name);
  return key(left) === key(right);
}

export function openMatchQuestion(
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
  const found = rows.find((row) => {
    const parsed = matchPayloadSchema.safeParse(row.payload);
    return (
      parsed.success && samePerson(parsed.data.party.name, payload.party.name)
    );
  });
  if (!found) return undefined;
  return addOtherDocument(db, found, payload);
}

/** The same person named in another document joins the open question. */
function addOtherDocument(
  db: Database,
  row: QuestionRow,
  payload: MatchPayload,
): QuestionRow {
  const current = matchPayloadSchema.parse(row.payload);
  const known = [current, ...(current.others ?? [])].some(
    (one) => one.path === payload.path && one.libraryKey === payload.libraryKey,
  );
  if (known) return row;
  const { libraryKey, path, file, party } = payload;
  const next = {
    ...current,
    others: [...(current.others ?? []), { libraryKey, path, file, party }],
  };
  db.update(personQuestion)
    .set({ payload: next })
    .where(eq(personQuestion.id, row.id))
    .run();
  return { ...row, payload: next };
}

/** The same answer applies to every other document that named the person. */
export async function settleOther(
  actor: CardActor,
  settled: { row: QuestionRow; link: string | null },
  answer: "yes" | "no",
  other: MatchTarget,
  now: Date,
): Promise<void> {
  if (answer === "no") {
    await linkMatchDocument(actor, other, settled.link);
    return;
  }
  const document = await readMatchDocument(actor, other);
  const cardRow =
    settled.row.cardId === null
      ? undefined
      : cardInWorkspace(actor.db, actor.workspaceId, settled.row.cardId);
  const link = actor.db.transaction(() =>
    applyMatchAnswer(
      actor,
      settled.row,
      cardRow,
      "yes",
      now,
      { ...other, confidence: 100 },
      document,
    ),
  );
  await linkMatchDocument(actor, other, link);
}
