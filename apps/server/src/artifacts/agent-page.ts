import type { AgentPageStats, Locale } from "@felis/shared";
import { and, asc, count, eq, gte, inArray, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  agentGroup,
  agentPage,
  board,
  boardCard,
  boardColumn,
  cardActivity,
  cardAssignee,
  channel,
  member,
  message,
  thread,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";

/** Makes an artifact the page of the agent who called the tool. */
export function setAgentPage(
  db: Database,
  agentMemberId: string,
  artifactId: string,
): void {
  const row = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, agentMemberId))
    .get();
  if (!row?.agentId) {
    throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  }
  db.insert(agentPage)
    .values({ agentId: row.agentId, artifactId })
    .onConflictDoUpdate({
      target: agentPage.agentId,
      set: { artifactId },
    })
    .run();
}

export function pageArtifactOf(
  db: Database,
  agentId: string,
): string | undefined {
  return db
    .select({ artifactId: agentPage.artifactId })
    .from(agentPage)
    .where(eq(agentPage.agentId, agentId))
    .get()?.artifactId;
}

const monthStart = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), 1);

function agentSeat(
  db: Database,
  agentId: string,
  workspaceId: string,
): string | undefined {
  return db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, agentId), eq(member.workspaceId, workspaceId)),
    )
    .get()?.id;
}

/** The cards assigned to this agent, directly or as a group's chief. */
function assignedCards(
  db: Database,
  workspaceId: string,
  memberId: string,
): string[] {
  const groups = db
    .select({ id: agentGroup.id })
    .from(agentGroup)
    .where(
      and(
        eq(agentGroup.workspaceId, workspaceId),
        eq(agentGroup.chiefMemberId, memberId),
      ),
    )
    .all()
    .map((row) => row.id);
  const byMember = eq(cardAssignee.memberId, memberId);
  const condition =
    groups.length === 0
      ? byMember
      : or(byMember, inArray(cardAssignee.groupId, groups));
  if (!condition) return [];
  return [
    ...new Set(
      db
        .select({ cardId: cardAssignee.cardId })
        .from(cardAssignee)
        .where(condition)
        .all()
        .map((row) => row.cardId),
    ),
  ];
}

/** The columns that mean « done » in the workspace's language, by id. */
function doneColumns(
  db: Database,
  workspaceId: string,
  locale: Locale,
): Map<string, string> {
  const name = translate(locale, "api:board.columns.done.name")
    .trim()
    .toLocaleLowerCase();
  const rows = db
    .select({ id: boardColumn.id, name: boardColumn.name })
    .from(boardColumn)
    .innerJoin(board, eq(board.id, boardColumn.boardId))
    .where(eq(board.workspaceId, workspaceId))
    .all();
  return new Map(
    rows
      .filter((row) => row.name.trim().toLocaleLowerCase() === name)
      .map((row) => [row.id, row.name]),
  );
}

function assignedCardRows(db: Database, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({
      id: boardCard.id,
      columnId: boardCard.columnId,
      createdAt: boardCard.createdAt,
      archivedAt: boardCard.archivedAt,
    })
    .from(boardCard)
    .where(
      and(eq(boardCard.workspaceId, workspaceId), inArray(boardCard.id, ids)),
    )
    .all();
}

/** When the card last moved to its done column, or when it was created there. */
function completedAt(
  db: Database,
  cardId: string,
  columnName: string,
  createdAt: Date,
): Date {
  const wanted = columnName.trim().toLocaleLowerCase();
  const moves = db
    .select({ at: cardActivity.createdAt, data: cardActivity.data })
    .from(cardActivity)
    .where(and(eq(cardActivity.cardId, cardId), eq(cardActivity.kind, "moved")))
    .orderBy(asc(cardActivity.createdAt), asc(cardActivity.id))
    .all();
  let doneAt = createdAt;
  for (const move of moves) {
    const to = move.data?.to;
    if (typeof to === "string" && to.trim().toLocaleLowerCase() === wanted) {
      doneAt = move.at;
    }
  }
  return doneAt;
}

function taskCounts(
  db: Database,
  workspaceId: string,
  memberId: string,
  since: Date,
): { done: number; inProgress: number } {
  const cards = assignedCardRows(
    db,
    workspaceId,
    assignedCards(db, workspaceId, memberId),
  );
  const done = doneColumns(db, workspaceId, workspaceLocale(db, workspaceId));
  let doneThisMonth = 0;
  let inProgress = 0;
  for (const card of cards) {
    const columnName = done.get(card.columnId);
    if (columnName === undefined) {
      if (card.archivedAt === null) inProgress += 1;
    } else if (completedAt(db, card.id, columnName, card.createdAt) >= since) {
      doneThisMonth += 1;
    }
  }
  return { done: doneThisMonth, inProgress };
}

function answersGiven(
  db: Database,
  workspaceId: string,
  memberId: string,
  since: Date,
): number {
  return (
    db
      .select({ n: count() })
      .from(message)
      .innerJoin(thread, eq(thread.id, message.threadId))
      .innerJoin(channel, eq(channel.id, thread.channelId))
      .where(
        and(
          eq(message.authorMemberId, memberId),
          eq(message.hidden, false),
          eq(channel.workspaceId, workspaceId),
          gte(message.createdAt, since),
        ),
      )
      .get()?.n ?? 0
  );
}

/** Real figures for an agent's page: its tasks and the answers it gave. */
export function agentPageStats(
  db: Database,
  agent: { id: string; workspaceId: string },
  now = new Date(),
): AgentPageStats {
  const memberId = agentSeat(db, agent.id, agent.workspaceId);
  if (!memberId) {
    return {
      tasksDoneThisMonth: 0,
      tasksInProgress: 0,
      answersThisMonth: 0,
    };
  }
  const since = monthStart(now);
  const tasks = taskCounts(db, agent.workspaceId, memberId, since);
  return {
    tasksDoneThisMonth: tasks.done,
    tasksInProgress: tasks.inProgress,
    answersThisMonth: answersGiven(db, agent.workspaceId, memberId, since),
  };
}
