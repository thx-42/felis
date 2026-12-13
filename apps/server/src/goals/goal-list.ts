import type { GoalListItem } from "@felis/shared";
import { and, desc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { goal } from "../db/schema.ts";
import { runDoing } from "../runs/journal.ts";
import { runOutcome } from "../runs/outcome.ts";
import { criteriaOf, type GoalRow, treeOf } from "./goal-rows.ts";
import {
  askingOf,
  goalSummary,
  managesGoal,
  seesGoal,
  type Viewer,
} from "./goal-view.ts";

const over = ["done", "refused", "stopped"] as const;
/** Older ones stay readable from the conversations they were born in. */
const shownOver = 30;

function itemOf(db: Database, row: GoalRow, viewer: Viewer): GoalListItem {
  const parts = treeOf(db, row.id);
  const criteria = criteriaOf(db, row.id);
  const asks = parts.flatMap((part) => {
    const asking = askingOf(db, part);
    return asking?.humanId === viewer.memberId
      ? [{ threadId: asking.threadId, memberId: part.ownerMemberId }]
      : [];
  });
  const decides =
    row.status === "approval" ||
    row.paused === "turns" ||
    row.paused === "error";
  const closed = row.endedAt !== null;
  const doing = parts.flatMap(({ runId, ownerMemberId }) =>
    runId !== null && runOutcome(db, runId).status === "running"
      ? [{ memberId: ownerMemberId, doing: runDoing(db, runId) }]
      : [],
  );
  return {
    ...goalSummary(db, row),
    title: row.title,
    criteria: {
      met: criteria.filter((one) => one.met).length,
      total: criteria.length,
    },
    needsYou:
      !closed && (asks.length > 0 || (decides && managesGoal(db, row, viewer))),
    asking: closed ? [] : asks,
    doing,
    mayManage: managesGoal(db, row, viewer),
    endedAt: row.endedAt?.toISOString() ?? null,
  };
}

/** The workspace's goals its reader sees: those going on, then the last ended. */
export function goalList(
  db: Database,
  workspaceId: string,
  viewer: Viewer,
): GoalListItem[] {
  const root = and(eq(goal.workspaceId, workspaceId), isNull(goal.parentId));
  const open = db
    .select()
    .from(goal)
    .where(and(root, notInArray(goal.status, [...over])))
    .orderBy(desc(goal.id))
    .all();
  const ended = db
    .select()
    .from(goal)
    .where(and(root, inArray(goal.status, [...over])))
    .orderBy(desc(goal.endedAt), desc(goal.id))
    .all();
  const seen = (row: GoalRow) =>
    seesGoal(db, row, viewer.memberId, viewer.userId);
  return [...open.filter(seen), ...ended.filter(seen).slice(0, shownOver)].map(
    (row) => itemOf(db, row, viewer),
  );
}
