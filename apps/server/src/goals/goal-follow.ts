import type { GoalLink } from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import { inChannel } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { channel, goal } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { tagWorkflowInput } from "../guard/entered.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { type GoalRow, requireGoal } from "./goal-rows.ts";
import { managesGoal, seesGoal, type Viewer } from "./goal-view.ts";

/**
 * The reached goal a new one goes on from. Its report goes to the agent that
 * takes over: only who manages it hands it on, and never out of a closed room.
 */
export function goalToFollow(
  db: Database,
  workspaceId: string,
  id: string,
  viewer: Viewer,
  agentMemberId: string,
): GoalRow {
  const row = requireGoal(db, workspaceId, id);
  if (!seesGoal(db, row, viewer.memberId, viewer.userId)) {
    throw new AppError("NOT_FOUND", "goals:errors.notFound");
  }
  if (!managesGoal(db, row, viewer)) {
    throw new AppError("FORBIDDEN", "goals:errors.notYours");
  }
  if (row.parentId !== null || row.status !== "done") {
    throw new AppError("INVALID_REQUEST", "goals:errors.notNow");
  }
  if (row.roomId !== null) {
    const room = db
      .select()
      .from(channel)
      .where(eq(channel.id, row.roomId))
      .get();
    if (!room || !inChannel(db, room, agentMemberId)) {
      throw new AppError("FORBIDDEN", "goals:errors.outOfRoom");
    }
  }
  return row;
}

/** What was asked and what came of it, for the agent that goes on from there. */
export function resultText(db: Database, row: GoalRow): string {
  return translate(
    workspaceLocale(db, row.workspaceId),
    "goals:model.following",
    {
      id: row.id,
      title: row.title,
      objective: row.objective,
      report: row.report ?? "",
    },
  );
}

/** The same beside a human's words: the report was written by an agent. */
export const taggedResult = (db: Database, row: GoalRow) =>
  tagWorkflowInput(resultText(db, row));

/** The goal it goes on from and those that go on from it, as far as they are seen. */
export function linksOf(db: Database, row: GoalRow, viewer: Viewer) {
  const seen = (rows: GoalRow[]): GoalLink[] =>
    rows
      .filter((one) => seesGoal(db, one, viewer.memberId, viewer.userId))
      .map(({ id, title }) => ({ id, title }));
  const before =
    row.afterGoalId === null
      ? []
      : db.select().from(goal).where(eq(goal.id, row.afterGoalId)).all();
  const next = db
    .select()
    .from(goal)
    .where(eq(goal.afterGoalId, row.id))
    .orderBy(asc(goal.id))
    .all();
  return { after: seen(before)[0] ?? null, next: seen(next) };
}
