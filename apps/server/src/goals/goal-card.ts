import { eq } from "drizzle-orm";
import { ownerOfMember } from "../agents/personal-guard.ts";
import { boardsOf } from "../board/board-boards.ts";
import { createCard, deleteCard, updateCard } from "../board/board-cards.ts";
import { columnsOf, ensureColumns } from "../board/board-columns.ts";
import type { Database } from "../db/database.ts";
import { boardCard, boardColumn } from "../db/schema.ts";
import { type GoalRow, patchGoal } from "./goal-rows.ts";

const contentOf = (row: GoalRow) => ({
  title: row.title,
  description: row.objective,
  assignees: [
    row.groupId === null
      ? { kind: "member" as const, memberId: row.ownerMemberId }
      : { kind: "group" as const, groupId: row.groupId },
  ],
});

/**
 * A goal lives on a card of the board (D-232). One born in a closed room has
 * none: the whole workspace reads the board (D-230). Nor has a personal
 * agent's, which works for its own human.
 */
export function openCard(db: Database, row: GoalRow): void {
  if (row.cardId !== null || row.roomId !== null) return;
  if (ownerOfMember(db, row.ownerMemberId) !== null) return;
  const [board] = boardsOf(db, row.workspaceId);
  if (!board) return;
  ensureColumns(db, row.workspaceId, board.id);
  const [first] = columnsOf(db, board.id);
  if (!first) return;
  const card = createCard(db, row.workspaceId, row.ownerMemberId, {
    columnId: first.id,
    ...contentOf(row),
  });
  patchGoal(db, row.id, { cardId: card.id, madeCard: true });
}

/** The card a goal made says what the goal says, once a human changed it. */
export function rewriteGoalCard(db: Database, row: GoalRow): void {
  if (row.cardId === null || !row.madeCard) return;
  const { workspaceId, ownerMemberId, cardId } = row;
  updateCard(db, workspaceId, ownerMemberId, cardId, contentOf(row));
}

/**
 * Launched, the card leaves the first column for the next; reached, it goes
 * to the last. Where a human put it otherwise is left alone.
 */
export function moveGoalCard(
  db: Database,
  row: GoalRow,
  to: "started" | "done",
): void {
  if (row.cardId === null) return;
  const place = db
    .select({ columnId: boardColumn.id, boardId: boardColumn.boardId })
    .from(boardCard)
    .innerJoin(boardColumn, eq(boardColumn.id, boardCard.columnId))
    .where(eq(boardCard.id, row.cardId))
    .get();
  if (!place) return;
  const columns = columnsOf(db, place.boardId);
  const at = columns.findIndex((column) => column.id === place.columnId);
  if (to === "started" && (at !== 0 || columns.length < 3)) return;
  const target = to === "started" ? columns[1] : columns.at(-1);
  if (!target || target.id === place.columnId) return;
  updateCard(db, row.workspaceId, row.ownerMemberId, row.cardId, {
    move: { columnId: target.id, index: Number.MAX_SAFE_INTEGER },
  });
}

/** A refused goal takes away the card it made, not one that was there. */
export function dropGoalCard(db: Database, row: GoalRow): void {
  if (row.cardId === null || !row.madeCard) return;
  // The goal outlives its card: the conversation still shows it as refused.
  patchGoal(db, row.id, { cardId: null, madeCard: false });
  deleteCard(db, row.workspaceId, row.cardId);
}
