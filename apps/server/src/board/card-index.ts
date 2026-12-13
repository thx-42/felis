import type { CardIndex } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { board, boardCard, boardColumn } from "../db/schema.ts";
import { boardsOf } from "./board-boards.ts";

/** Every card not archived, with its board and column, board then column then card order. */
export function cardIndex(db: Database, workspaceId: string): CardIndex {
  boardsOf(db, workspaceId);
  const rows = db
    .select({ card: boardCard, column: boardColumn, board })
    .from(boardCard)
    .innerJoin(boardColumn, eq(boardCard.columnId, boardColumn.id))
    .innerJoin(board, eq(boardColumn.boardId, board.id))
    .where(
      and(eq(boardCard.workspaceId, workspaceId), isNull(boardCard.archivedAt)),
    )
    .orderBy(
      asc(board.position),
      asc(boardColumn.position),
      asc(boardCard.position),
      asc(boardCard.id),
    )
    .all();
  return {
    cards: rows.map((entry) => ({
      id: entry.card.id,
      title: entry.card.title,
      boardId: entry.board.id,
      boardName: entry.board.name,
      columnName: entry.column.name,
    })),
  };
}
