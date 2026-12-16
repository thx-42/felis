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
  return { ...next, boards };
}
