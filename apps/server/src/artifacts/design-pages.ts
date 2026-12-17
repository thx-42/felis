// The pages of a design, as a human changes them (D-271).
import { boardPage, type Canvas, type CanvasPage } from "@felis/shared";
import { AppError } from "../errors.ts";

export type Layout = {
  pages: CanvasPage[];
  moves: { file: string; page: string }[];
};

/** Each moved board's new page; refuses a board or a page that is not there. */
function movesOf(canvas: Canvas, layout: Layout): Map<string, string> {
  const files = new Set(canvas.boards.map((board) => board.file));
  const pages = new Set(layout.pages.map((page) => page.id));
  return new Map(
    layout.moves.map(({ file, page }) => {
      if (!files.has(file)) {
        throw new AppError("INVALID_REQUEST", "artifacts:errors.unknownBoard", {
          params: { file },
        });
      }
      if (!pages.has(page)) {
        throw new AppError("INVALID_REQUEST", "artifacts:errors.unknownPage", {
          params: { page },
        });
      }
      return [file, page];
    }),
  );
}

/** Between two boards, as the design guide asks of the agent. */
const gap = 80;

/**
 * A moved board, set to the right of the boards already on its new page: kept
 * where it was, it would cover the one there, often at the same 0, 0.
 */
function placed(boards: Canvas["boards"], canvas: Canvas, file: string) {
  const moved = boards.find((board) => board.file === file);
  if (moved === undefined) return boards;
  const there = boards.filter(
    (board) =>
      board.file !== file &&
      boardPage(canvas, board) === boardPage(canvas, moved),
  );
  if (there.length === 0) return boards;
  const x = Math.max(...there.map((board) => board.x + board.w)) + gap;
  const y = Math.min(...there.map((board) => board.y));
  return boards.map((board) =>
    board.file === file ? { ...board, x, y } : board,
  );
}

/**
 * The index with its new pages. A page leaves only once empty, and a board
 * changes page only when moved: one that was implicitly on the first page
 * stays there by name if another takes that place.
 */
export function applyLayout(canvas: Canvas, layout: Layout): Canvas {
  const moves = movesOf(canvas, layout);
  const kept = new Set(layout.pages.map((page) => page.id));
  const next = { ...canvas, pages: layout.pages };
  const boards = canvas.boards.map((board) => {
    const moved = moves.get(board.file);
    if (moved !== undefined) return { ...board, page: moved };
    const page = boardPage(canvas, board);
    if (page === undefined) return board;
    if (!kept.has(page)) {
      throw new AppError(
        "DESIGN_PAGE_NOT_EMPTY",
        "artifacts:errors.pageNotEmpty",
      );
    }
    return boardPage(next, board) === page ? board : { ...board, page };
  });
  // Moved for real: not onto the page it was already on.
  const arrived = layout.moves.filter(({ file, page }) => {
    const before = canvas.boards.find((board) => board.file === file);
    return before !== undefined && boardPage(canvas, before) !== page;
  });
  const settled = arrived.reduce(
    (all, { file }) => placed(all, { ...next, boards: all }, file),
    boards,
  );
  return { ...next, boards: settled };
}
