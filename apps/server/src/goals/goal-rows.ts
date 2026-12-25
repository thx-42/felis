import type { GoalStatus } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { goal, goalCriterion, goalMessage } from "../db/schema.ts";
import { AppError } from "../errors.ts";

export type GoalRow = typeof goal.$inferSelect;
export type CriterionRow = typeof goalCriterion.$inferSelect;

/** Goal, part, part of a part: deeper, nobody follows who does what. */
export const maxDepth = 3;

const closed: readonly GoalStatus[] = ["done", "refused", "stopped"];
const launched: readonly GoalStatus[] = [
  "active",
  "waiting",
  "checking",
  "review",
];

export const isClosed = (row: GoalRow) => closed.includes(row.status);
export const isLaunched = (row: GoalRow) => launched.includes(row.status);

export function goalOf(db: Database, id: string): GoalRow | undefined {
  return db.select().from(goal).where(eq(goal.id, id)).get();
}

export function requireGoal(
  db: Database,
  workspaceId: string,
  id: string,
): GoalRow {
  const row = db
    .select()
    .from(goal)
    .where(and(eq(goal.id, id), eq(goal.workspaceId, workspaceId)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "goals:errors.notFound");
  return row;
}

/** The goal and all its parts, the goal first, then in the order given. */
export function treeOf(db: Database, rootId: string): GoalRow[] {
  return db
    .select()
    .from(goal)
    .where(eq(goal.rootId, rootId))
    .orderBy(asc(goal.id))
    .all();
}

export function goalOfThread(
  db: Database,
  threadId: string,
): GoalRow | undefined {
  return db.select().from(goal).where(eq(goal.threadId, threadId)).get();
}

export function patchGoal(
  db: Database,
  id: string,
  values: Partial<typeof goal.$inferInsert>,
): void {
  db.update(goal).set(values).where(eq(goal.id, id)).run();
}

/** Wakes a part's agent at the next pump, with a line saying why. */
export function wakeGoal(
  db: Database,
  id: string,
  news = "",
  values: Partial<typeof goal.$inferInsert> = {},
): void {
  const row = goalOf(db, id);
  if (!row) return;
  patchGoal(db, id, {
    due: true,
    ...(row.status === "waiting" && { status: "active" as const }),
    ...(news && { news: [row.news, news].filter(Boolean).join("\n") }),
    ...values,
  });
}

export function criteriaOf(db: Database, goalId: string): CriterionRow[] {
  return db
    .select()
    .from(goalCriterion)
    .where(eq(goalCriterion.goalId, goalId))
    .orderBy(asc(goalCriterion.id))
    .all();
}

export function setCriteria(
  db: Database,
  goalId: string,
  texts: readonly string[],
): void {
  // One kept as it was stays reached, with what was said of it.
  const before = new Map(criteriaOf(db, goalId).map((one) => [one.text, one]));
  db.delete(goalCriterion).where(eq(goalCriterion.goalId, goalId)).run();
  for (const text of texts) {
    const { met = false, note = null } = before.get(text) ?? {};
    db.insert(goalCriterion)
      .values({ id: newId(), goalId, text, met, note })
      .run();
  }
}

export function markCriterion(
  db: Database,
  id: string,
  met: boolean,
  note: string | null,
): void {
  db.update(goalCriterion)
    .set({ met, note })
    .where(eq(goalCriterion.id, id))
    .run();
}

export function depthOf(db: Database, row: GoalRow): number {
  let depth = 1;
  let parentId = row.parentId;
  while (parentId !== null) {
    depth += 1;
    parentId = goalOf(db, parentId)?.parentId ?? null;
  }
  return depth;
}

export function messagesOf(db: Database, rootId: string) {
  return db
    .select()
    .from(goalMessage)
    .where(eq(goalMessage.goalId, rootId))
    .orderBy(asc(goalMessage.id))
    .all();
}
