import { and, eq, inArray, isNotNull, isNull, notInArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { boardCard, boardColumn, goal } from "../db/schema.ts";
import { type GoalRow, patchGoal } from "./goal-rows.ts";

/**
 * The cards that are goals now (D-233): off the board, they live on the Goals
 * page. A goal refused or stopped gives its card back.
 */
export function cardsHeld(
  db: Database,
  cardIds: readonly string[],
): Set<string> {
  if (cardIds.length === 0) return new Set();
  const rows = db
    .select({ cardId: goal.cardId })
    .from(goal)
    .where(
      and(
        inArray(goal.cardId, [...cardIds]),
        isNull(goal.parentId),
        notInArray(goal.status, ["refused", "stopped"]),
      ),
    )
    .all();
  return new Set(rows.flatMap(({ cardId }) => cardId ?? []));
}

/** Its card leaves the board, or comes back to it, as the goal now stands. */
export function placeGoalCard(db: Database, { cardId }: GoalRow): void {
  if (cardId === null) return;
  const held = cardsHeld(db, [cardId]).has(cardId);
  db.update(boardCard)
    .set({ archivedAt: held ? new Date() : null })
    .where(
      and(
        eq(boardCard.id, cardId),
        held ? isNull(boardCard.archivedAt) : isNotNull(boardCard.archivedAt),
      ),
    )
    .run();
}

/** Before its cards are deleted: goals no longer live on a board. */
export function freeGoals(
  db: Database,
  place: { boardId: string } | { cardId: string },
): void {
  const rows =
    "cardId" in place
      ? db.select().from(goal).where(eq(goal.cardId, place.cardId)).all()
      : db
          .select()
          .from(goal)
          .where(
            inArray(
              goal.cardId,
              db
                .select({ id: boardCard.id })
                .from(boardCard)
                .innerJoin(boardColumn, eq(boardColumn.id, boardCard.columnId))
                .where(eq(boardColumn.boardId, place.boardId)),
            ),
          )
          .all();
  for (const row of rows) patchGoal(db, row.id, { cardId: null });
}
