import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { goal } from "../db/schema.ts";
import { runOutcome } from "../runs/outcome.ts";
import { judgeGoal } from "./goal-judge.ts";
import type { InCharge } from "./goal-people.ts";
import {
  type GoalRow,
  goalOf,
  goalOfThread,
  isClosed,
  patchGoal,
  treeOf,
} from "./goal-rows.ts";
import { closeGoal } from "./goal-store.ts";
import {
  changed,
  type GoalEngineDeps,
  type GoalWork,
  hold,
  pump,
  reasonOf,
  turnFailed,
} from "./goal-turns.ts";

async function judge(work: GoalWork, row: GoalRow): Promise<void> {
  const { db } = work;
  try {
    const met = await judgeGoal(work, row);
    const now = goalOf(db, row.id);
    if (!now || !met || isClosed(now)) return;
    const before = treeOf(db, now.rootId);
    closeGoal(db, now, "done");
    const closed = before.filter((one) => {
      const after = goalOf(db, one.id);
      return after !== undefined && isClosed(after);
    });
    await cancelRuns(work, closed, true);
    work.notices?.goal?.(row.id, "done");
  } catch (error) {
    work.logger?.warn({ err: error, goalId: row.id }, "Goal not checked");
    const now = goalOf(db, row.id);
    if (now?.status === "checking") {
      hold(work, now, "error", reasonOf(work, row, error));
    }
  }
}

/** Its agent says the goal is reached: someone else looks. */
function check(work: GoalWork, row: GoalRow): void {
  if (work.judging.has(row.id)) return;
  const done = judge(work, row).finally(() => {
    work.judging.delete(row.id);
    changed(work, row);
    pump(work);
  });
  work.judging.set(row.id, done);
}

/** What a turn left behind, read from the run and from what it did. */
function settle(work: GoalWork, row: GoalRow, runId: string): void {
  const { db } = work;
  const { status, error } = runOutcome(db, runId);
  if (status === "waiting" || status === "running") return;
  patchGoal(db, row.id, { runId: null });
  if (status === "error") turnFailed(work, row, error ?? "");
  else if (status === "done") patchGoal(db, row.id, { failures: 0 });
  // Not handed back, or cut by a pause or a restart: the work goes on.
  if (row.status === "active") patchGoal(db, row.id, { due: true });
  if (row.status === "checking" && row.paused === null) check(work, row);
  changed(work, row);
}

/** Stops the turns under way; those that asked a human only if told to. */
async function cancelRuns(
  work: GoalWork,
  rows: readonly GoalRow[],
  askingToo: boolean,
): Promise<void> {
  for (const { id, runId } of rows) {
    if (runId === null) continue;
    const asking = runOutcome(work.db, runId).status === "waiting";
    if (asking && !askingToo) continue;
    await work.cancel(runId);
    const now = goalOf(work.db, id);
    if (now?.runId === runId) settle(work, now, runId);
  }
}

/** At startup, once the runs themselves were recovered. */
function recover(work: GoalWork): void {
  const { db } = work;
  const cut = db.select().from(goal).where(isNotNull(goal.runId)).all();
  for (const row of cut) {
    if (row.runId !== null) settle(work, row, row.runId);
  }
  const unchecked = db
    .select()
    .from(goal)
    .where(
      and(eq(goal.status, "checking"), isNull(goal.paused), isNull(goal.runId)),
    )
    .all();
  for (const row of unchecked) check(work, row);
  pump(work);
}

function resume(work: GoalWork, root: GoalRow, addTurns: number): void {
  const { db } = work;
  for (const one of treeOf(db, root.id)) patchGoal(db, one.id, { failures: 0 });
  const maxTurns = root.maxTurns + addTurns;
  patchGoal(db, root.id, { paused: null, error: null, maxTurns });
  if (root.status === "checking" && root.runId === null) check(work, root);
  changed(work, root);
  pump(work);
}

/**
 * Another agent takes over what a deleted one had in hand (D-240): a thread of
 * its own, the whole discussion to read, and the goal goes on.
 */
async function handOver(
  work: GoalWork,
  root: GoalRow,
  from: string,
  to: InCharge,
): Promise<void> {
  const { db } = work;
  const theirs = () =>
    treeOf(db, root.id).filter(
      (one) => one.ownerMemberId === from && !isClosed(one),
    );
  await cancelRuns(work, theirs(), true);
  for (const one of theirs()) {
    patchGoal(db, one.id, {
      ownerMemberId: to.memberId,
      groupId: to.groupId,
      threadId: null,
      readMessageId: "",
    });
  }
  const now = goalOf(db, root.id);
  if (now && !isClosed(now)) resume(work, now, 0);
}

async function stop(work: GoalWork, asked: GoalRow): Promise<void> {
  const { db } = work;
  const row = goalOf(db, asked.id);
  // Reached while the human was still deciding to stop it: it stays reached.
  if (!row || isClosed(row)) return;
  const before = treeOf(db, row.rootId);
  closeGoal(db, row, "stopped");
  const closed = before.filter((one) => {
    const now = goalOf(db, one.id);
    return now !== undefined && isClosed(now);
  });
  await cancelRuns(work, closed, true);
  changed(work, row);
  pump(work);
}

/**
 * Makes goals go on (D-232). The database is the queue: a part that is `due`
 * gets a turn, an ordinary run, as soon as its goal may take one. Every end of
 * run comes back through `ended`, so a restart loses nothing.
 */
export function createGoalEngine(deps: GoalEngineDeps) {
  const work: GoalWork = { ...deps, judging: new Map() };
  return {
    pump: () => pump(work),
    changed: (row: GoalRow) => changed(work, row),
    /** A run stopped: the goal it was a turn of, if any, goes on. */
    ended(job: { runId: string; threadId: string }): void {
      const row = goalOfThread(work.db, job.threadId);
      if (row?.runId === job.runId) settle(work, row, job.runId);
      pump(work);
    },
    /** Questions already asked stay open: answering them is the human's. */
    async pause(root: GoalRow): Promise<void> {
      hold(work, root, "human");
      await cancelRuns(work, treeOf(work.db, root.id), false);
    },
    resume: (root: GoalRow, addTurns = 0) => resume(work, root, addTurns),
    handOver: (root: GoalRow, from: string, to: InCharge) =>
      handOver(work, root, from, to),
    stop: (row: GoalRow) => stop(work, row),
    recover: () => recover(work),
    /** Resolves once no goal is being checked; true when one was. */
    async idle(): Promise<boolean> {
      const checks = [...work.judging.values()];
      await Promise.all(checks);
      return checks.length > 0;
    },
  };
}

export type GoalEngine = ReturnType<typeof createGoalEngine>;
