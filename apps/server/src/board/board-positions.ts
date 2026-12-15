import { and, asc, desc, eq, gt, isNull, ne } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import type { Database } from "../db/database.ts";
import { boardCard } from "../db/schema.ts";

/** The key of the last card of a column, archived ones included. */
export function lastPosition(db: Database, columnId: string): string | null {
  return (
    db
      .select({ position: boardCard.position })
      .from(boardCard)
      .where(eq(boardCard.columnId, columnId))
      .orderBy(desc(boardCard.position))
      .limit(1)
      .get()?.position ?? null
  );
}

/**
 * Where a restored card goes back: its place, unless another card took the
 * same key meanwhile; then just after that one, so no two keys are equal.
 */
export function restoredPosition(
  db: Database,
  card: typeof boardCard.$inferSelect,
): string {
  const live = and(
    eq(boardCard.columnId, card.columnId),
    isNull(boardCard.archivedAt),
    ne(boardCard.id, card.id),
  );
  const taken = db
    .select({ id: boardCard.id })
    .from(boardCard)
    .where(and(live, eq(boardCard.position, card.position)))
    .get();
  if (!taken) return card.position;
  const next = db
    .select({ position: boardCard.position })
    .from(boardCard)
    .where(and(live, gt(boardCard.position, card.position)))
    .orderBy(asc(boardCard.position))
    .limit(1)
    .get();
  return generateKeyBetween(card.position, next?.position ?? null);
}
