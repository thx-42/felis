import type {
  BoardColumn,
  BoardSummary,
  CreateBoard,
  UpdateBoard,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { board } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { columnsOf, ensureColumns } from "./board-columns.ts";

type BoardRow = typeof board.$inferSelect;

function boardRows(db: Database, workspaceId: string): BoardRow[] {
  return db
    .select()
    .from(board)
    .where(eq(board.workspaceId, workspaceId))
    .orderBy(asc(board.position), asc(board.id))
    .all();
}

/** The board's place among the workspace boards. */
function positionAt(
  db: Database,
  workspaceId: string,
  boardId: string,
  index: number,
): string {
  const others = boardRows(db, workspaceId).filter((row) => row.id !== boardId);
  const at = Math.min(index, others.length);
  return generateKeyBetween(
    others[at - 1]?.position ?? null,
    others[at]?.position ?? null,
  );
}

function insertBoard(db: Database, workspaceId: string, name: string): string {
  const id = newId();
  const last = boardRows(db, workspaceId).at(-1)?.position ?? null;
  db.insert(board)
    .values({
      id,
      workspaceId,
      name,
      position: generateKeyBetween(last, null),
      createdAt: new Date(),
    })
    .run();
  ensureColumns(db, workspaceId, id);
  return id;
}

/** Creates « Général » (api:board.defaultName, langue du workspace) with the default columns when the workspace has no board. */
export function ensureBoards(db: Database, workspaceId: string): void {
  if (boardRows(db, workspaceId).length > 0) return;
  insertBoard(
    db,
    workspaceId,
    translate(workspaceLocale(db, workspaceId), "api:board.defaultName"),
  );
}

export function boardsOf(db: Database, workspaceId: string): BoardSummary[] {
  ensureBoards(db, workspaceId);
  return boardRows(db, workspaceId).map((row) => ({
    id: row.id,
    name: row.name,
  }));
}

export function requireBoard(
  db: Database,
  workspaceId: string,
  boardId: string,
): BoardRow {
  const row = db
    .select()
    .from(board)
    .where(and(eq(board.id, boardId), eq(board.workspaceId, workspaceId)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row;
}

export function createBoard(
  db: Database,
  workspaceId: string,
  input: CreateBoard,
): string {
  ensureBoards(db, workspaceId);
  return insertBoard(db, workspaceId, input.name);
}

export function updateBoard(
  db: Database,
  workspaceId: string,
  boardId: string,
  input: UpdateBoard,
): void {
  const target = requireBoard(db, workspaceId, boardId);
  const position =
    input.index === undefined
      ? undefined
      : positionAt(db, workspaceId, boardId, input.index);
  if (input.name === undefined && position === undefined) return;
  db.update(board)
    .set({
      ...(input.name !== undefined && { name: input.name }),
      ...(position !== undefined && { position }),
    })
    .where(eq(board.id, target.id))
    .run();
}

/** A board of the workspace that may go: the last one stays. */
export function requireDeletable(
  db: Database,
  workspaceId: string,
  boardId: string,
) {
  const target = requireBoard(db, workspaceId, boardId);
  if (boardRows(db, workspaceId).length <= 1) {
    throw new AppError("INVALID_REQUEST", "api:errors.boardLastBoard");
  }
  return target;
}

/** Its columns and cards go with it (cascade). */
export function deleteBoard(
  db: Database,
  workspaceId: string,
  boardId: string,
): void {
  const target = requireDeletable(db, workspaceId, boardId);
  db.delete(board).where(eq(board.id, target.id)).run();
}

const sameName = (left: string, right: string): boolean =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

/** A board by id or name (case-insensitive), as an agent names it. */
export function boardOfRef(
  db: Database,
  workspaceId: string,
  raw: string,
): BoardSummary {
  const boards = boardsOf(db, workspaceId);
  const found =
    boards.find((entry) => entry.id === raw.trim()) ??
    boards.find((entry) => sameName(entry.name, raw));
  if (found) return found;
  throw new AppError("NOT_FOUND", "runs:model.board.noBoard", {
    params: {
      name: raw.trim(),
      boards: boards.map((entry) => entry.name).join(", "),
    },
  });
}

export function boardNameOf(
  db: Database,
  workspaceId: string,
  boardId: string,
): string {
  return requireBoard(db, workspaceId, boardId).name;
}

/** A column by id or name, in one board or the only board that has that name. */
export function columnOfRef(
  db: Database,
  workspaceId: string,
  raw: string,
  boardId?: string,
): { board: BoardSummary; column: BoardColumn } {
  const wanted = raw.trim();
  if (boardId !== undefined) {
    const found = requireBoard(db, workspaceId, boardId);
    const board = { id: found.id, name: found.name };
    const column = columnsOf(db, board.id).find(
      (entry) => entry.id === wanted || sameName(entry.name, wanted),
    );
    if (column) return { board, column };
    throw noColumn(
      wanted,
      columnsOf(db, board.id).map((entry) => entry.name),
    );
  }
  const boards = boardsOf(db, workspaceId).map((board) => ({
    board,
    columns: columnsOf(db, board.id),
  }));
  const matches = boards.flatMap(({ board, columns }) =>
    columns
      .filter((column) => column.id === wanted || sameName(column.name, wanted))
      .map((column) => ({ board, column })),
  );
  const [only] = matches;
  if (matches.length === 1 && only) return only;
  if (matches.length > 1) {
    throw new AppError("INVALID_REQUEST", "runs:model.board.ambiguousColumn", {
      params: {
        name: wanted,
        boards: boards.map(({ board }) => board.name).join(", "),
      },
    });
  }
  throw noColumn(
    wanted,
    boards.flatMap(({ columns }) => columns.map((entry) => entry.name)),
  );
}

function noColumn(name: string, columns: string[]): AppError {
  return new AppError("NOT_FOUND", "runs:model.board.noColumn", {
    params: { name, columns: columns.join(", ") },
  });
}
