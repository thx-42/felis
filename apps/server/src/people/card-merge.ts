import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  card,
  cardAlias,
  cardFact,
  cardName,
  cardNote,
  personQuestion,
  rejectedFact,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { replaceCardInDocuments } from "../library/document-people.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import { requirePeopleAdmin } from "./card-policy.ts";
import { recipientsFor } from "./card-questions.ts";
import { type CardRow, cardInWorkspace, toSummary } from "./card-rows.ts";

function moveNotes(db: Database, fromId: string, intoId: string): void {
  for (const row of db
    .select()
    .from(rejectedFact)
    .where(eq(rejectedFact.cardId, fromId))
    .all())
    db.insert(rejectedFact)
      .values({ ...row, cardId: intoId })
      .onConflictDoNothing()
      .run();
  db.update(cardFact)
    .set({ cardId: intoId })
    .where(eq(cardFact.cardId, fromId))
    .run();
  db.update(cardNote)
    .set({ cardId: intoId })
    .where(eq(cardNote.cardId, fromId))
    .run();
}

function moveNames(db: Database, fromId: string, intoId: string): void {
  const taken = new Set(
    db
      .select({ audience: cardName.audience })
      .from(cardName)
      .where(eq(cardName.cardId, intoId))
      .all()
      .map((row) => row.audience),
  );
  for (const row of db
    .select()
    .from(cardName)
    .where(eq(cardName.cardId, fromId))
    .all()) {
    const where = and(
      eq(cardName.cardId, fromId),
      eq(cardName.audience, row.audience),
    );
    if (taken.has(row.audience)) {
      db.delete(cardName).where(where).run();
    } else {
      db.update(cardName).set({ cardId: intoId }).where(where).run();
    }
  }
}

function moveAliases(
  db: Database,
  fromId: string,
  intoId: string,
  fromName: string,
): void {
  const taken = new Map(
    db
      .select()
      .from(cardAlias)
      .where(eq(cardAlias.cardId, intoId))
      .all()
      .map((row) => [row.name, row.confirmed] as const),
  );
  for (const row of db
    .select()
    .from(cardAlias)
    .where(eq(cardAlias.cardId, fromId))
    .all()) {
    const already = taken.get(row.name);
    if (already === undefined) {
      db.insert(cardAlias)
        .values({
          cardId: intoId,
          name: row.name,
          confirmed: row.confirmed,
        })
        .run();
    } else if (!already && row.confirmed) {
      db.update(cardAlias)
        .set({ confirmed: true })
        .where(and(eq(cardAlias.cardId, intoId), eq(cardAlias.name, row.name)))
        .run();
    }
  }
  db.insert(cardAlias)
    .values({ cardId: intoId, name: fromName, confirmed: true })
    .onConflictDoUpdate({
      target: [cardAlias.cardId, cardAlias.name],
      set: { confirmed: true },
    })
    .run();
}

/** The one non-admin who reads a card: its member, else its owner. */
export function readerOf(row: CardRow): string | null {
  return row.kind === "member" ? row.memberId : row.ownerMemberId;
}

/**
 * A merge never shows one member's card to another member: each side is read
 * by admins only, or by the merged card's reader already (D-299). Admin-only
 * data is the admin's to share, by merging it.
 */
function assertSameReaders(from: CardRow, into: CardRow): void {
  const merged =
    into.memberId ?? (from.kind === "member" ? from.memberId : null);
  const after = merged ?? into.ownerMemberId;
  const shared = (row: CardRow) => {
    const reader = readerOf(row);
    return reader === null || reader === after;
  };
  if (!shared(from) || !shared(into)) {
    throw new AppError("INVALID_REQUEST", "api:errors.cardMergeReaders");
  }
}

/** Questions follow the card before `from` is deleted (they cascade). */
function moveQuestions(db: Database, fromId: string, intoId: string): void {
  db.update(personQuestion)
    .set({ cardId: intoId })
    .where(eq(personQuestion.cardId, fromId))
    .run();
}

/** Open questions are asked again of whoever may answer them now. */
function reaskQuestions(db: Database, into: CardRow): void {
  db.update(personQuestion)
    .set({ recipientIds: recipientsFor(db, into.workspaceId, into) })
    .where(
      and(eq(personQuestion.cardId, into.id), isNull(personQuestion.answer)),
    )
    .run();
}

/**
 * Merges `from` into `into`: facts, notes, names and other names follow, the
 * old name stays as a confirmed alias, and `from` is deleted. Two members'
 * cards are never merged.
 */
export async function mergeCards(
  actor: CardActor,
  from: CardRow,
  intoId: string,
): Promise<CardRow> {
  requirePeopleAdmin(actor.db, actor.workspaceId, actor.memberId);
  const { db, workspaceId } = actor;
  const into = cardInWorkspace(db, workspaceId, intoId);
  if (from.id === into.id) {
    throw new AppError("INVALID_REQUEST", "api:errors.cardMergeSame");
  }
  if (from.kind === "member" && into.kind === "member") {
    throw new AppError("INVALID_REQUEST", "api:errors.cardMergeMembers");
  }
  assertSameReaders(from, into);
  const updated = db.transaction(() => {
    moveNotes(db, from.id, into.id);
    moveNames(db, from.id, into.id);
    moveAliases(db, from.id, into.id, from.name);
    moveQuestions(db, from.id, into.id);
    db.delete(card).where(eq(card.id, from.id)).run();
    if (from.memberId !== null && into.memberId === null) {
      db.update(card)
        .set({ memberId: from.memberId, kind: "member" })
        .where(eq(card.id, into.id))
        .run();
    }
    const merged = cardInWorkspace(db, workspaceId, into.id);
    reaskQuestions(db, merged);
    logCardChange(actor, {
      objectId: merged.id,
      summaryKey: "cardMerged",
      summaryParams: { from: from.name, name: merged.name },
      before: { from: toSummary(from), into: toSummary(into) },
      after: toSummary(merged),
    });
    return merged;
  });
  if (actor.dataDir !== undefined) {
    await replaceCardInDocuments(
      { db, dataDir: actor.dataDir },
      workspaceId,
      from.id,
      into.id,
    );
  }
  return updated;
}
