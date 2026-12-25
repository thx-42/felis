import type { GoalDetail, GoalPart, GoalSummary } from "@felis/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { mayAnswer, ownerOfMember } from "../agents/personal-guard.ts";
import { inChannel, readsThread, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { channel, goal, run, thread } from "../db/schema.ts";
import { agreementsOf } from "./agreements.ts";
import { trustable } from "./goal-human.ts";
import {
  criteriaOf,
  type GoalRow,
  isClosed,
  messagesOf,
  treeOf,
} from "./goal-rows.ts";
import { teamOf } from "./goal-store.ts";
import { rootOf } from "./goal-thread.ts";

export type Viewer = { memberId: string; userId: string };

/**
 * Who sees a goal: those who see the closed room it was born in (D-230). A
 * personal agent's own goal, on no card, is for its human and for whoever
 * asked for it.
 */
export function seesGoal(
  db: Database,
  row: GoalRow,
  memberId: string,
  userId: string | null = null,
): boolean {
  const root = rootOf(db, row);
  if (root.roomId !== null) {
    const room = db
      .select()
      .from(channel)
      .where(eq(channel.id, root.roomId))
      .get();
    return room !== undefined && inChannel(db, room, memberId);
  }
  if (root.cardId !== null) return true;
  const owner = ownerOfMember(db, root.ownerMemberId);
  return owner === null || [owner, root.requesterUserId].includes(userId ?? "");
}

/**
 * Who may launch, change, speak to, pause and stop it: whoever sees it, unless
 * a personal agent works on it with its owner's powers (D-229).
 */
export function managesGoal(
  db: Database,
  row: GoalRow,
  { memberId, userId }: Viewer,
): boolean {
  const root = rootOf(db, row);
  if (!seesGoal(db, root, memberId, userId)) return false;
  if (!mayAnswer(db, root.ownerMemberId, userId)) return false;
  return teamOf(db, root.id).every((id) => {
    const owner = ownerOfMember(db, id);
    return owner === null || owner === userId || owner !== root.requesterUserId;
  });
}

/** The person the goal works for, or someone who may manage it, settles an agreement. */
export function mayDecideGoal(
  db: Database,
  row: GoalRow,
  viewer: Viewer,
): boolean {
  const root = rootOf(db, row);
  if (root.requesterUserId !== null && root.requesterUserId === viewer.userId) {
    return true;
  }
  return managesGoal(db, root, viewer);
}

/** The conversation where a part's turn waits for a human. */
export function askingOf(db: Database, row: GoalRow) {
  if (row.runId === null || row.threadId === null) return undefined;
  return db
    .select({ threadId: run.threadId, humanId: thread.createdByMemberId })
    .from(run)
    .innerJoin(thread, eq(thread.id, run.threadId))
    .where(and(eq(run.id, row.runId), eq(run.status, "waiting")))
    .get();
}

/** The agent's work holds what its tools read: only who reads that conversation sees it. */
function readableThread(db: Database, row: GoalRow, viewer: Viewer) {
  if (row.threadId === null) return null;
  const place = threadPlace(db, row.threadId);
  const reads = place && readsThread(db, place, viewer.memberId);
  return reads ? row.threadId : null;
}

function partOf(db: Database, row: GoalRow, viewer: Viewer): GoalPart {
  const asking = askingOf(db, row);
  return {
    id: row.id,
    parentId: row.parentId,
    title: row.title,
    objective: row.objective,
    criteria: criteriaOf(db, row.id).map(({ id, text, met, note }) => ({
      id,
      text,
      met,
      note,
    })),
    memberId: row.ownerMemberId,
    status: row.status,
    working: row.runId !== null && !asking,
    asks: asking
      ? {
          threadId: asking.threadId,
          mine: asking.humanId === viewer.memberId,
        }
      : null,
    report: row.report,
    workThreadId: readableThread(db, row, viewer),
  };
}

export function goalDetail(
  db: Database,
  row: GoalRow,
  viewer: Viewer,
): Omit<GoalDetail, "after" | "next"> {
  const root = rootOf(db, row);
  return {
    id: root.id,
    workspaceId: root.workspaceId,
    cardId: root.cardId,
    groupId: root.groupId,
    createdByMemberId: root.createdByMemberId,
    trustMemberId:
      root.status === "approval"
        ? (trustable(db, root, viewer.userId)?.memberId ?? null)
        : null,
    paused: root.paused,
    error: root.error,
    turnsUsed: root.turnsUsed,
    maxTurns: root.maxTurns,
    effort: root.effort ?? null,
    parts: treeOf(db, root.id).map((one) => partOf(db, one, viewer)),
    messages: messagesOf(db, root.id).map((one) => ({
      id: one.id,
      memberId: one.authorMemberId,
      body: one.bodyMd,
      at: one.createdAt.toISOString(),
    })),
    agreements: agreementsOf(db, root.id),
    mayManage: managesGoal(db, root, viewer),
    mayDecide: mayDecideGoal(db, root, viewer),
  };
}

/** Where a goal stands, in a few facts. */
export function goalSummary(db: Database, row: GoalRow): GoalSummary {
  const asks = treeOf(db, row.id).some((one) => askingOf(db, one));
  return {
    id: row.id,
    status: row.status,
    paused: row.paused,
    asks: asks && !isClosed(row),
    turnsUsed: row.turnsUsed,
    maxTurns: row.maxTurns,
    memberIds: teamOf(db, row.id),
  };
}

/** The last goal of each card. */
export function goalsOfCards(
  db: Database,
  cardIds: string[],
): Map<string, GoalSummary> {
  const found = new Map<string, GoalSummary>();
  if (cardIds.length === 0) return found;
  const rows = db
    .select()
    .from(goal)
    .where(and(inArray(goal.cardId, cardIds), isNull(goal.parentId)))
    .orderBy(asc(goal.id))
    .all();
  for (const row of rows) {
    if (row.cardId === null) continue;
    found.set(row.cardId, goalSummary(db, row));
  }
  return found;
}
