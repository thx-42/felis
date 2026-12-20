import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardAlias, cardFact, cardName, cardNote } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import { requirePeopleAdmin } from "./card-policy.ts";
import { type CardRow, cardInWorkspace, toSummary } from "./card-rows.ts";

function moveNotes(db: Database, fromId: string, intoId: string): void {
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

/**
 * Merges `from` into `into`: facts, notes, names and other names follow, the
 * old name stays as a confirmed alias, and `from` is deleted. Two members'
 * cards are never merged.
 */
export function mergeCards(
  actor: CardActor,
  from: CardRow,
  intoId: string,
): CardRow {
  requirePeopleAdmin(actor.db, actor.workspaceId, actor.memberId);
  const { db, workspaceId } = actor;
  const into = cardInWorkspace(db, workspaceId, intoId);
  if (from.id === into.id) {
    throw new AppError("INVALID_REQUEST", "api:errors.cardMergeSame");
  }
  if (from.kind === "member" && into.kind === "member") {
    throw new AppError("INVALID_REQUEST", "api:errors.cardMergeMembers");
  }
  return db.transaction(() => {
    moveNotes(db, from.id, into.id);
    moveNames(db, from.id, into.id);
    moveAliases(db, from.id, into.id, from.name);
    db.delete(card).where(eq(card.id, from.id)).run();
    if (from.memberId !== null && into.memberId === null) {
      db.update(card)
        .set({ memberId: from.memberId, kind: "member" })
        .where(eq(card.id, into.id))
        .run();
    }
    const updated = cardInWorkspace(db, workspaceId, into.id);
    logCardChange(actor, {
      objectId: updated.id,
      summaryKey: "cardMerged",
      summaryParams: { from: from.name, name: updated.name },
      before: { from: toSummary(from), into: toSummary(into) },
      after: toSummary(updated),
    });
    return updated;
  });
}
