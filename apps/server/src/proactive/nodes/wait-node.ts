import { setTimeout as sleep } from "node:timers/promises";
import type { WorkflowNode } from "@felis/shared";
import type { Database } from "../../db/database.ts";
import { workspaceTimezone } from "../../db/workspace-timezone.ts";
import { nextClockTime } from "../schedule-times.ts";
import type { NodeOutcome, NodeRun } from "../workflow-run.ts";

type WaitNode = Extract<WorkflowNode, { type: "wait" }>;

/** Milliseconds until the next HH:MM in the workspace's time zone. */
export function untilNext(clock: string, timezone: string, now: Date): number {
  return nextClockTime(clock, timezone, now).getTime() - now.getTime();
}

/**
 * Holds the branch for a while; a stopped run stops waiting. After a
 * restart, the run resumes and the wait ends when it would have (tranche 8).
 */
export async function runWaitNode(
  deps: { db: Database; now?: () => Date },
  run: NodeRun<WaitNode>,
): Promise<NodeOutcome> {
  const { config } = run.node;
  const timezone = workspaceTimezone(deps.db, run.workspaceId);
  const now = deps.now?.() ?? new Date();
  // Resumed after a restart: the wait counts from when it first began.
  const began = run.startedAt ?? now;
  const total =
    "minutes" in config
      ? config.minutes * 60_000
      : untilNext(config.until, timezone, began);
  const ms = Math.max(0, began.getTime() + total - now.getTime());
  await sleep(ms, undefined, { signal: run.signal });
  return { status: "done", output: {} };
}
