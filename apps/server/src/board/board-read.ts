import {
  type Board,
  type BoardCard,
  type CardActivity,
  type CardAssignee,
  type CardDetail,
  type CardIndex,
  type CardSession,
  cardActivitySchema,
  checklistCount,
  type GoalSummary,
} from "@felis/shared";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  agentGroup,
  board,
  boardCard,
  boardColumn,
  cardActivity,
  cardAssignee,
  member,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { goalsOfCards } from "../goals/goal-view.ts";
import { boardsOf, requireBoard } from "./board-boards.ts";
import { columnsOf, ensureColumns, requireColumn } from "./board-columns.ts";
import { sessionsOfCards } from "./card-sessions.ts";

type CardRow = typeof boardCard.$inferSelect;
type AssigneeRow = typeof cardAssignee.$inferSelect;
type ActivityRow = typeof cardActivity.$inferSelect;

export function findCard(
  db: Database,
  workspaceId: string,
  cardId: string,
): CardRow {
  const row = db
    .select()
    .from(boardCard)
    .where(
      and(eq(boardCard.id, cardId), eq(boardCard.workspaceId, workspaceId)),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row;
}

export function toCardAssignee(row: AssigneeRow): CardAssignee {
  if (row.memberId !== null) {
    return { kind: "member", memberId: row.memberId };
  }
  if (row.groupId !== null) {
    return { kind: "group", groupId: row.groupId };
  }
  throw unknownAssignee();
}

const unknownAssignee = () =>
  new AppError("INVALID_REQUEST", "api:errors.boardAssigneeUnknown");

/** A member of this workspace, or a group of it; anything else says what to do. */
export function requireCardAssignee(
  db: Database,
  workspaceId: string,
  assignee: CardAssignee,
): CardAssignee {
  if (assignee.kind === "member") {
    const row = db
      .select({ id: member.id })
      .from(member)
      .where(
        and(
          eq(member.id, assignee.memberId),
          eq(member.workspaceId, workspaceId),
        ),
      )
      .get();
    if (!row) throw unknownAssignee();
  } else {
    const row = db
      .select({ id: agentGroup.id })
      .from(agentGroup)
      .where(
        and(
          eq(agentGroup.id, assignee.groupId),
          eq(agentGroup.workspaceId, workspaceId),
        ),
      )
      .get();
    if (!row) throw unknownAssignee();
  }
  return assignee;
}

function toCard(
  row: CardRow,
  boardId: string,
  assignees: CardAssignee[],
  comments: number,
  sessions: CardSession[],
  goal: GoalSummary | undefined,
): BoardCard {
  return {
    id: row.id,
    boardId,
    columnId: row.columnId,
    title: row.title,
    description: row.descriptionMd,
    assignees,
    checklist: checklistCount(row.descriptionMd),
    comments,
    sessions,
    goal: goal ?? null,
    archived: row.archivedAt !== null,
    createdByMemberId: row.createdByMemberId,
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

/** Assignees and comment counts for many cards, in a couple of queries. */
function extrasOf(db: Database, cardIds: string[]) {
  const assignees = new Map<string, CardAssignee[]>();
  const comments = new Map<string, number>();
  if (cardIds.length === 0) {
    const sessions = new Map<string, CardSession[]>();
    return { assignees, comments, sessions, goals: goalsOfCards(db, []) };
  }
  const assigneeRows = db
    .select()
    .from(cardAssignee)
    .where(inArray(cardAssignee.cardId, cardIds))
    .orderBy(asc(cardAssignee.id))
    .all();
  for (const row of assigneeRows) {
    const list = assignees.get(row.cardId) ?? [];
    list.push(toCardAssignee(row));
    assignees.set(row.cardId, list);
  }
  const commentRows = db
    .select({ cardId: cardActivity.cardId })
    .from(cardActivity)
    .where(
      and(
        inArray(cardActivity.cardId, cardIds),
        eq(cardActivity.kind, "comment"),
      ),
    )
    .all();
  for (const row of commentRows) {
    comments.set(row.cardId, (comments.get(row.cardId) ?? 0) + 1);
  }
  const sessions = sessionsOfCards(db, cardIds);
  return { assignees, comments, sessions, goals: goalsOfCards(db, cardIds) };
}

const compareKeys = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

export function readBoard(
  db: Database,
  workspaceId: string,
  boardId: string,
  archived: boolean,
): Board {
  const found = requireBoard(db, workspaceId, boardId);
  ensureColumns(db, workspaceId, boardId);
  const columns = columnsOf(db, boardId);
  const columnIds = columns.map((column) => column.id);
  const rows =
    columnIds.length === 0
      ? []
      : db
          .select()
          .from(boardCard)
          .where(
            and(
              eq(boardCard.workspaceId, workspaceId),
              inArray(boardCard.columnId, columnIds),
              archived
                ? isNotNull(boardCard.archivedAt)
                : isNull(boardCard.archivedAt),
            ),
          )
          .all();
  const columnOrder = new Map(
    columns.map((column, index) => [column.id, index]),
  );
  rows.sort((left, right) => {
    const byColumn =
      (columnOrder.get(left.columnId) ?? 0) -
      (columnOrder.get(right.columnId) ?? 0);
    return (
      byColumn ||
      compareKeys(left.position, right.position) ||
      compareKeys(left.id, right.id)
    );
  });
  const extras = extrasOf(
    db,
    rows.map((row) => row.id),
  );
  return {
    id: found.id,
    name: found.name,
    columns,
    cards: rows.map((row) =>
      toCard(
        row,
        found.id,
        extras.assignees.get(row.id) ?? [],
        extras.comments.get(row.id) ?? 0,
        extras.sessions.get(row.id) ?? [],
        extras.goals.get(row.id),
      ),
    ),
  };
}

export function readCard(
  db: Database,
  workspaceId: string,
  cardId: string,
): CardDetail {
  const row = findCard(db, workspaceId, cardId);
  const column = requireColumn(db, workspaceId, row.columnId);
  const extras = extrasOf(db, [cardId]);
  const activity = db
    .select()
    .from(cardActivity)
    .where(eq(cardActivity.cardId, cardId))
    .orderBy(asc(cardActivity.id))
    .all()
    .map(toActivity);
  return {
    ...toCard(
      row,
      column.boardId,
      extras.assignees.get(cardId) ?? [],
      extras.comments.get(cardId) ?? 0,
      extras.sessions.get(cardId) ?? [],
      extras.goals.get(cardId),
    ),
    activity,
  };
}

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

function toActivity(row: ActivityRow): CardActivity {
  const base = {
    id: row.id,
    memberId: row.memberId,
    at: new Date(row.createdAt).toISOString(),
    kind: row.kind,
  };
  if (row.kind === "comment") {
    return cardActivitySchema.parse({ ...base, body: row.bodyMd ?? "" });
  }
  if (
    row.kind === "moved" ||
    row.kind === "assigned" ||
    row.kind === "unassigned"
  ) {
    return cardActivitySchema.parse({ ...base, ...(row.data ?? {}) });
  }
  return cardActivitySchema.parse(base);
}
