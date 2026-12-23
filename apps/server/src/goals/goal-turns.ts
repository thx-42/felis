import type { GoalPause } from "@felis/shared";
import { and, inArray, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { goal } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { hiddenAsk } from "../proactive/hidden-ask.ts";
import { appendEvent } from "../runs/journal.ts";
import { runOutcome } from "../runs/outcome.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import { turnAsk } from "./goal-ask.ts";
import { requireAgent } from "./goal-people.ts";
import {
  type GoalRow,
  isClosed,
  patchGoal,
  treeOf,
  wakeGoal,
} from "./goal-rows.ts";
import { goalThread, rootOf } from "./goal-thread.ts";

/** Agents of one goal working at the same time, at most. */
const maxAtWork = 3;
/** Turns ended in error in a row before a human is called. */
const maxFailures = 3;

/** What a human is told of a goal while they look elsewhere. */
export type GoalNotice = "approval" | "turns" | "error" | "done";

export type GoalEngineDeps = ToollessDeps & {
  logger?: Logger | undefined;
  notices?: { goal?(goalId: string, what: GoalNotice): void } | undefined;
  notify(workspaceId: string): void;
  /** Starts a run in a thread and returns its id, without waiting for it. */
  start(
    threadId: string,
    agentMemberId: string,
    requester: string | null,
  ): string;
  cancel(runId: string): Promise<void>;
  /** A run is at work in the thread, be it a turn of the goal or not. */
  busy(threadId: string): boolean;
  /** No turn starts while an update waits for the agents (D-237). */
  held?: (() => boolean) | undefined;
};

export type GoalWork = GoalEngineDeps & {
  /** The goals another model is checking. */
  judging: Map<string, Promise<void>>;
};

export function reasonOf(work: GoalWork, row: GoalRow, error: unknown) {
  const locale = workspaceLocale(work.db, row.workspaceId);
  return error instanceof AppError
    ? error.messageIn(locale)
    : translate(locale, "goals:errors.unexpected");
}

export function changed(work: GoalWork, row: GoalRow): void {
  const payload = { goalId: row.rootId };
  appendEvent(work.db, row.workspaceId, "goal.changed", payload);
  work.notify(row.workspaceId);
}

/** Holds the whole goal until a human says otherwise. */
export function hold(
  work: GoalWork,
  root: GoalRow,
  why: GoalPause,
  error: string | null = null,
): void {
  patchGoal(work.db, root.id, { paused: why, error });
  if (why !== "human") work.notices?.goal?.(root.id, why);
  changed(work, root);
}

/** A turn ended in error: it is tried again, then a human is called. */
export function turnFailed(work: GoalWork, row: GoalRow, error: string): void {
  const failures = row.failures + 1;
  patchGoal(work.db, row.id, { failures, due: true });
  if (failures >= maxFailures) hold(work, rootOf(work.db, row), "error", error);
}

function startTurn(work: GoalWork, root: GoalRow, row: GoalRow): void {
  const { db } = work;
  try {
    requireAgent(db, row.workspaceId, row.ownerMemberId);
    const place = goalThread(db, row);
    patchGoal(db, root.id, { turnsUsed: root.turnsUsed + 1 });
    hiddenAsk(db, place.id, place.humanId, turnAsk(db, row));
    patchGoal(db, row.id, { due: false, news: "" });
    const runId = work.start(place.id, row.ownerMemberId, place.requester);
    patchGoal(db, row.id, { runId });
    changed(work, root);
  } catch (error) {
    work.logger?.warn({ err: error, goalId: row.id }, "Goal turn not started");
    // The turn did not happen: its credit and its due mark come back, so the
    // goal resumes with the turn it was about to take, once. What it was to
    // read there is still unread.
    patchGoal(db, root.id, { turnsUsed: root.turnsUsed });
    patchGoal(db, row.id, {
      due: true,
      runId: null,
      news: row.news,
      readMessageId: row.readMessageId,
    });
    hold(work, root, "error", reasonOf(work, row, error));
  }
}

/** Everyone waits for someone: the one in charge has to decide. */
function unstick(work: GoalWork, root: GoalRow): boolean {
  if (root.status !== "waiting" || work.judging.has(root.id)) return false;
  const locale = workspaceLocale(work.db, root.workspaceId);
  wakeGoal(work.db, root.id, translate(locale, "goals:model.allWait"));
  return true;
}

/** Starts one turn the goal may take now; false when there is none. */
function advance(work: GoalWork, rootId: string): boolean {
  const { db } = work;
  const tree = treeOf(db, rootId);
  const [root] = tree;
  if (!root || isClosed(root) || root.paused !== null) return false;
  const open = tree.filter((one) => one.runId !== null);
  const busy = new Set(open.map((one) => one.ownerMemberId));
  const next = tree.find(
    (one) =>
      one.due &&
      one.runId === null &&
      one.status === "active" &&
      !busy.has(one.ownerMemberId) &&
      (one.threadId === null || !work.busy(one.threadId)),
  );
  if (!next) return open.length === 0 && unstick(work, root);
  // Who waits for a human's answer leaves its place to the others.
  const atWork = open.filter(
    (one) => runOutcome(db, one.runId ?? "").status !== "waiting",
  );
  if (atWork.length >= maxAtWork) return false;
  if (root.turnsUsed >= root.maxTurns) {
    hold(work, root, "turns");
    return false;
  }
  startTurn(work, root, next);
  return true;
}

/** Starts every turn that may start. */
export function pump(work: GoalWork): void {
  if (work.held?.()) return;
  const roots = work.db
    .selectDistinct({ id: goal.rootId })
    .from(goal)
    .where(and(inArray(goal.status, ["active", "waiting"]), isNull(goal.runId)))
    .all();
  for (const { id } of roots) {
    while (advance(work, id));
  }
}
