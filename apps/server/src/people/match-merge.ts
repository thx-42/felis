import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { personQuestion } from "../db/schema.ts";
import { fold } from "../documents/fold.ts";
import type { CardActor } from "./card-log.ts";
import { cardInWorkspace, type QuestionRow } from "./card-rows.ts";
import { rememberRejection } from "./fact-review.ts";
import {
  applyMatchAnswer,
  linkMatchDocument,
  readMatchDocument,
} from "./match-answer.ts";
import {
  type MatchPayload,
  type MatchTarget,
  matchPayloadSchema,
  matchRejection,
} from "./match-payload.ts";
import { matchScore } from "./name-match.ts";
import { withoutHonorific } from "./name-parse.ts";

/**
 * Two readings that can be one person: « M. DELMAS PIERRE », « P. Delmas » and
 * « Mr Pierre Delmaz » are one question about « M. DELMAS »; « Paul Delmas »
 * is not (another first name), nor a woman (another sex).
 */
export function samePerson(left: string, right: string): boolean {
  if (fold(left) === fold(right)) return true;
  const result = matchScore(
    { name: left, kind: "person", data: [] },
    { names: [right], facts: [] },
  );
  return (
    result.clash === "none" &&
    result.shared.some((field) => ["family", "given"].includes(field)) &&
    !result.different.some((field) =>
      ["sex", "sexGuess", "given", "family"].includes(field),
    )
  );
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

/** A file read again asks afresh, or no longer asks: its open questions go. */
export function withdrawMatches(
  db: Database,
  workspaceId: string,
  where: Pick<MatchTarget, "libraryKey" | "path">,
): void {
  const open = db
    .select()
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.workspaceId, workspaceId),
        eq(personQuestion.kind, "match"),
        isNull(personQuestion.answer),
      ),
    )
    .all();
  const here = (one: MatchTarget) =>
    one.path === where.path && one.libraryKey === where.libraryKey;
  for (const row of open) {
    const parsed = matchPayloadSchema.safeParse(row.payload);
    if (!parsed.success) continue;
    const { others = [], ...first } = parsed.data;
    const left = others.filter((one) => !here(one));
    const [next, ...rest] = here(first) ? left : [first, ...left];
    const same = eq(personQuestion.id, row.id);
    if (!next) db.delete(personQuestion).where(same).run();
    else if (here(first) || left.length < others.length)
      db.update(personQuestion)
        .set({ payload: { ...first, ...next, others: rest } })
        .where(same)
        .run();
  }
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
    if (settled.row.cardId)
      rememberRejection(actor.db, settled.row.cardId, {
        key: matchRejection,
        value: withoutHonorific(other.party.name),
      });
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
