import type {
  BoardColumn,
  CardAssignee,
  CardDetail,
  Locale,
  UpdateCard,
} from "@felis/shared";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { freeGoals } from "../goals/goal-card.ts";
import { openGoalOnCard } from "../goals/goal-store.ts";
import { type TextKey, type TextParams, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { type AgentAction, authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import {
  boardNameOf,
  boardOfRef,
  boardsOf,
  columnOfRef,
} from "./board-boards.ts";
import {
  addComment,
  createCard,
  deleteCard,
  updateCard,
} from "./board-cards.ts";
import { readBoard, readCard } from "./board-read.ts";
import {
  commentCardInput,
  createCardInput,
  deleteCardInput,
  listBoardInput,
  readCardInput,
  updateCardInput,
} from "./board-tool-input.ts";
import {
  activityOf,
  addedOf,
  assigneeLabel,
  assigneesOf,
  boardMenuText,
  refuseAssignment,
} from "./board-tool-people.ts";

export { boardToolSpecs } from "./board-tool-input.ts";
export const boardToolNames = [
  "list_board",
  "read_card",
  "create_card",
  "update_card",
  "comment_card",
  "delete_card",
];
type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
};
type Answer = { text: string; failed: boolean };
type Written = Answer & { added?: CardAssignee[]; cardId?: string };
type Ready = Where & { locale: Locale };
const ok = (text: string): Answer => ({ text, failed: false });
const fail = (
  locale: Locale,
  key: TextKey,
  params: TextParams = {},
): Answer => ({ text: translate(locale, key, params), failed: true });
const actions: Record<string, AgentAction> = {
  list_board: "board.read",
  read_card: "board.read",
  create_card: "board.write",
  update_card: "board.write",
  comment_card: "board.write",
  delete_card: "board.write",
};

function detailOf(where: Ready, id: string): CardDetail {
  try {
    return readCard(where.db, where.workspaceId, id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") {
      throw new AppError("NOT_FOUND", "runs:model.board.noCard", {
        params: { id },
      });
    }
    throw error;
  }
}

function listBoard(where: Ready, raw: unknown): Answer {
  const { archived, board } = listBoardInput(where.locale).parse(raw);
  const only = archived ?? false;
  const boards = boardsOf(where.db, where.workspaceId);
  if (board === undefined && boards.length > 1) {
    return ok(boardMenuText(where, only));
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
        assignees: card.assignees.map((assignee) =>
          assigneeLabel(where.db, assignee),
        ),
        checklist: `${card.checklist.done}/${card.checklist.total}`,
        comments: card.comments,
      })),
  }));
  return ok(JSON.stringify({ board: read.name, columns }));
}

function readOne(where: Ready, raw: unknown): Answer {
  const { id } = readCardInput(where.locale).parse(raw);
  const card = detailOf(where, id);
  const column = columnOfRef(
    where.db,
    where.workspaceId,
    card.columnId,
    card.boardId,
  ).column.name;
  return ok(
    JSON.stringify({
      id: card.id,
      title: card.title,
      board: boardNameOf(where.db, where.workspaceId, card.boardId),
      column,
      description: card.description,
      assignees: card.assignees.map((assignee) =>
        assigneeLabel(where.db, assignee),
      ),
      archived: card.archived,
      activity: card.activity.map((entry) =>
        activityOf(where.db, where.locale, entry),
      ),
    }),
  );
}

function createOne(where: Ready, raw: unknown): Written {
  const input = createCardInput(where.locale).parse(raw);
  const { column } = columnOfRef(
    where.db,
    where.workspaceId,
    input.column,
    input.board === undefined
      ? undefined
      : boardOfRef(where.db, where.workspaceId, input.board).id,
  );
  const assignees = assigneesOf(where, input);
  const refused = refuseAssignment(where, assignees);
  if (refused) return { text: refused, failed: true };
  const created = createCard(where.db, where.workspaceId, where.agentMemberId, {
    columnId: column.id,
    title: input.title,
    ...(input.description !== undefined && {
      description: input.description,
    }),
    assignees,
  });
  return {
    text: translate(where.locale, "runs:model.board.created", {
      title: input.title,
      column: column.name,
      id: created.id,
    }),
    failed: false,
    added: created.added,
    cardId: created.id,
  };
}

function moveOf(
  card: CardDetail,
  target: BoardColumn | undefined,
  position: number | undefined,
): UpdateCard["move"] {
  if (position !== undefined) {
    return { columnId: target?.id ?? card.columnId, index: position };
  }
  if (target !== undefined && target.id !== card.columnId) {
    return { columnId: target.id, index: Number.MAX_SAFE_INTEGER };
  }
  return undefined;
}

function updateOne(where: Ready, raw: unknown): Written {
  const input = updateCardInput(where.locale).parse(raw);
  const card = detailOf(where, input.id);
  const target =
    input.column === undefined
      ? undefined
      : columnOfRef(where.db, where.workspaceId, input.column, card.boardId)
          .column;
  const replacing = input.members !== undefined || input.groups !== undefined;
  const assignees = replacing ? assigneesOf(where, input) : undefined;
  if (assignees) {
    const refused = refuseAssignment(where, addedOf(card, assignees));
    if (refused) return { text: refused, failed: true };
  }
  const move = moveOf(card, target, input.position);
  const updated = updateCard(
    where.db,
    where.workspaceId,
    where.agentMemberId,
    input.id,
    {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.description !== undefined && {
        description: input.description,
      }),
      ...(assignees !== undefined && { assignees }),
      ...(move !== undefined && { move }),
      ...(input.archived !== undefined && { archived: input.archived }),
    },
  );
  return {
    text: translate(where.locale, "runs:model.board.updated", { id: input.id }),
    failed: false,
    added: updated.added,
    cardId: input.id,
  };
}

function commentOne(where: Ready, raw: unknown): Written {
  const { id, body } = commentCardInput(where.locale).parse(raw);
  detailOf(where, id);
  addComment(where.db, where.workspaceId, where.agentMemberId, id, body);
  return {
    text: translate(where.locale, "runs:model.board.commented", { id }),
    failed: false,
    cardId: id,
  };
}

function deleteOne(where: Ready, raw: unknown): Written {
  const { id } = deleteCardInput(where.locale).parse(raw);
  const card = detailOf(where, id);
  if (openGoalOnCard(where.db, id))
    return fail(where.locale, "goals:model.cardHasGoal");
  freeGoals(where.db, { cardId: id });
  deleteCard(where.db, where.workspaceId, id);
  const text = translate(where.locale, "runs:model.board.deleted", {
    title: card.title,
    id,
  });
  return { text, failed: false, cardId: id };
}

const handlers: Record<string, (where: Ready, raw: unknown) => Written> = {
  list_board: listBoard,
  read_card: readOne,
  create_card: createOne,
  update_card: updateOne,
  comment_card: commentOne,
  delete_card: deleteOne,
};

/** The board's six tools: each call shows in the conversation (D-132). */
export function boardTool(
  where: Where,
  name: string,
  input: unknown,
): Answer & { added?: CardAssignee[]; cardId?: string } {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const action = actions[name];
  const handler = handlers[name];
  if (!action || !handler) return fail(locale, "runs:model.refusedByRule");
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
  });
  if (verdict !== "allow") return fail(locale, "runs:model.refusedByRule");
  try {
    return handler({ ...where, locale }, input);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail(locale, "runs:model.board.invalid", {
        issues: z.prettifyError(error),
      });
    }
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}
