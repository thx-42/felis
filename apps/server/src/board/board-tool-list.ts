import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { boardOfRef, boardsOf } from "./board-boards.ts";
import { boardsElsewhere } from "./board-place.ts";
import { readBoard } from "./board-read.ts";
import { listBoardInput } from "./board-tool-input.ts";
import {
  assigneeLabel,
  type BoardWhere,
  boardMenu,
} from "./board-tool-people.ts";

type Ready = BoardWhere & { threadId?: string | undefined };

/** An empty board here must not pass for "no card anywhere" (D-421). */
function withElsewhere(where: Ready, shown: object, archived: boolean): string {
  const elsewhere = boardsElsewhere(where, archived);
  if (elsewhere.length === 0) return JSON.stringify(shown);
  return JSON.stringify({
    ...shown,
    otherWorkspaces: elsewhere,
    otherWorkspacesHint: translate(where.locale, "runs:model.board.elsewhere"),
  });
}

/** What list_board answers: one board, or the boards to choose from. */
export function listBoardText(where: Ready, raw: unknown): string {
  const { archived, board } = listBoardInput(where.locale).parse(raw);
  const only = archived ?? false;
  const boards = boardsOf(where.db, where.workspaceId);
  if (board === undefined && boards.length > 1) {
    return withElsewhere(where, boardMenu(where, only), only);
  }
  const target =
    board === undefined
      ? boards[0]
      : boardOfRef(where.db, where.workspaceId, board);
  if (!target) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const read = readBoard(where.db, where.workspaceId, target.id, only);
  const columns = read.columns.map((column) => ({
    name: column.name,
    description: column.description,
    cards: read.cards
      .filter((card) => card.columnId === column.id)
      .map((card) => ({
        id: card.id,
        title: card.title,
        dueDate: card.dueDate ?? null,
        assignees: card.assignees.map((assignee) =>
          assigneeLabel(where.db, assignee),
        ),
        checklist: `${card.checklist.done}/${card.checklist.total}`,
        comments: card.comments,
      })),
  }));
  const shown = { board: read.name, columns };
  // Naming a board is already choosing where.
  return board === undefined
    ? withElsewhere(where, shown, only)
    : JSON.stringify(shown);
}
