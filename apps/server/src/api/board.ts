import {
  addCommentSchema,
  boardQuerySchema,
  type CardAssignee,
  createBoardSchema,
  createCardSchema,
  createColumnSchema,
  deleteColumnSchema,
  updateBoardSchema,
  updateCardSchema,
  updateColumnSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import {
  boardsOf,
  createBoard,
  deleteBoard,
  requireDeletable,
  updateBoard,
} from "../board/board-boards.ts";
import {
  addComment,
  createCard,
  deleteCard,
  updateCard,
} from "../board/board-cards.ts";
import {
  createColumn,
  deleteColumn,
  requireColumn,
  updateColumn,
} from "../board/board-columns.ts";
import { cardIndex, readBoard, readCard } from "../board/board-read.ts";
import { scheduleCardWakes } from "../board/card-wakes.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { tellGoal } from "../goals/goal-human.ts";
import { openGoalOnCard, openGoalsIn } from "../goals/goal-store.ts";
import { managesGoal } from "../goals/goal-view.ts";
import type { RunService } from "../runs/service.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:workspaceId";
type BoardContext = Context<SessionEnv>;

/** The signed-in user's seat, or NOT_FOUND when they are not a member. */
const seatOf = (db: Database, context: BoardContext) => {
  const workspaceId = context.req.param("workspaceId");
  if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return requireMember(db, context.var.userId, workspaceId);
};

const boardsBody = (db: Database, workspaceId: string) => ({
  boards: boardsOf(db, workspaceId),
});

function boardRoutesOf(db: Database, runs: RunService) {
  const seat = (context: BoardContext) => seatOf(db, context);
  return new Hono<SessionEnv>()
    .get(`${base}/boards`, (context) =>
      context.json(boardsBody(db, seat(context).workspaceId)),
    )
    .post(`${base}/boards`, jsonBody(createBoardSchema), (context) => {
      const ws = seat(context).workspaceId;
      createBoard(db, ws, context.req.valid("json"));
      return context.json(boardsBody(db, ws), 201);
    })
    .patch(
      `${base}/boards/:boardId`,
      jsonBody(updateBoardSchema),
      (context) => {
        const ws = seat(context).workspaceId;
        updateBoard(
          db,
          ws,
          context.req.param("boardId"),
          context.req.valid("json"),
        );
        return context.json(boardsBody(db, ws));
      },
    )
    .delete(`${base}/boards/:boardId`, async (context) => {
      const ws = seat(context).workspaceId;
      const boardId = context.req.param("boardId");
      requireDeletable(db, ws, boardId);
      // Its goals go with its cards: their agents stop first.
      for (const goal of openGoalsIn(db, { boardId })) {
        await runs.goals.stop(goal);
      }
      deleteBoard(db, ws, boardId);
      return context.json(boardsBody(db, ws));
    })
    .get(`${base}/boards/:boardId`, (context) => {
      const ws = seat(context).workspaceId;
      const query = boardQuerySchema.safeParse(context.req.query());
      if (!query.success) {
        throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
      }
      return context.json(
        readBoard(
          db,
          ws,
          context.req.param("boardId"),
          query.data.archived === "1",
        ),
      );
    })
    .post(
      `${base}/boards/:boardId/columns`,
      jsonBody(createColumnSchema),
      (context) => {
        const ws = seat(context).workspaceId;
        const boardId = context.req.param("boardId");
        createColumn(db, ws, boardId, context.req.valid("json"));
        return context.json(readBoard(db, ws, boardId, false), 201);
      },
    );
}

function columnRoutes(db: Database) {
  const seat = (context: BoardContext) => seatOf(db, context);
  const boardOf = (ws: string, columnId: string) =>
    requireColumn(db, ws, columnId).boardId;
  return new Hono<SessionEnv>()
    .patch(
      `${base}/board/columns/:columnId`,
      jsonBody(updateColumnSchema),
      (context) => {
        const ws = seat(context).workspaceId;
        const columnId = context.req.param("columnId");
        const boardId = boardOf(ws, columnId);
        updateColumn(db, ws, columnId, context.req.valid("json"));
        return context.json(readBoard(db, ws, boardId, false));
      },
    )
    .delete(
      `${base}/board/columns/:columnId`,
      jsonBody(deleteColumnSchema),
      (context) => {
        const ws = seat(context).workspaceId;
        const columnId = context.req.param("columnId");
        const boardId = boardOf(ws, columnId);
        const fromQuery = context.req.query("moveCardsTo");
        const input =
          fromQuery === undefined
            ? context.req.valid("json")
            : { moveCardsTo: fromQuery };
        deleteColumn(db, ws, columnId, input);
        return context.json(readBoard(db, ws, boardId, false));
      },
    );
}

/** Agents newly given the card, or told of a comment, start on it (D-132). */
function wake(
  db: Database,
  me: { id: string; workspaceId: string },
  cardId: string,
  assignees: CardAssignee[],
  reason: "assigned" | "comment",
) {
  scheduleCardWakes(db, {
    workspaceId: me.workspaceId,
    cardId,
    by: me.id,
    assignees,
    reason,
  });
}

function cardRoutes(db: Database) {
  const seat = (context: BoardContext) => seatOf(db, context);
  return new Hono<SessionEnv>()
    .get(`${base}/cards`, (context) =>
      context.json(cardIndex(db, seat(context).workspaceId)),
    )
    .post(`${base}/board/cards`, jsonBody(createCardSchema), (context) => {
      const me = seat(context);
      const card = createCard(
        db,
        me.workspaceId,
        me.id,
        context.req.valid("json"),
      );
      wake(db, me, card.id, card.added, "assigned");
      return context.json(readCard(db, me.workspaceId, card.id), 201);
    })
    .get(`${base}/board/cards/:cardId`, (context) => {
      const ws = seat(context).workspaceId;
      return context.json(readCard(db, ws, context.req.param("cardId")));
    })
    .patch(
      `${base}/board/cards/:cardId`,
      jsonBody(updateCardSchema),
      (context) => {
        const me = seat(context);
        const { added } = updateCard(
          db,
          me.workspaceId,
          me.id,
          context.req.param("cardId"),
          context.req.valid("json"),
        );
        wake(db, me, context.req.param("cardId"), added, "assigned");
        return context.json(
          readCard(db, me.workspaceId, context.req.param("cardId")),
        );
      },
    );
}

function cardTailRoutes(db: Database, runs: RunService) {
  const seat = (context: BoardContext) => seatOf(db, context);
  return new Hono<SessionEnv>()
    .post(
      `${base}/board/cards/:cardId/comments`,
      jsonBody(addCommentSchema),
      (context) => {
        const me = seat(context);
        addComment(
          db,
          me.workspaceId,
          me.id,
          context.req.param("cardId"),
          context.req.valid("json").body,
        );
        const card = readCard(db, me.workspaceId, context.req.param("cardId"));
        // A human's word reaches the agents on the card, or on its goal.
        const { userId } = context.var;
        const goal = openGoalOnCard(db, card.id);
        if (!goal) wake(db, me, card.id, card.assignees, "comment");
        else if (managesGoal(db, goal, { memberId: me.id, userId })) {
          tellGoal(db, goal, me.id, context.req.valid("json").body);
          runs.goals.changed(goal);
          runs.goals.pump();
        }
        return context.json(card, 201);
      },
    )
    .delete(`${base}/board/cards/:cardId`, async (context) => {
      const ws = seat(context).workspaceId;
      const card = readCard(db, ws, context.req.param("cardId"));
      const goal = openGoalOnCard(db, card.id);
      if (goal) await runs.goals.stop(goal);
      deleteCard(db, ws, card.id);
      return context.json(readBoard(db, ws, card.boardId, false));
    });
}

/**
 * A workspace's task boards: boards, columns and cards, as Trello's (D-132,
 * D-133). Writes on a board answer with the list or the whole board; writes on
 * a card with the card.
 */
export function boardRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .route("/", boardRoutesOf(db, runs))
    .route("/", columnRoutes(db))
    .route("/", cardRoutes(db))
    .route("/", cardTailRoutes(db, runs));
}
