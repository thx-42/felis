import type { ExecuteDeps, Job } from "./execute.ts";
import { finishRun } from "./finish.ts";
import { createHeldAnswers } from "./held-answers.ts";
import { jobOf, type RunServiceDeps } from "./job.ts";
import { resumeRun } from "./pause.ts";
import {
  type Active,
  allStopped,
  answering,
  ended,
  joined,
  type Line,
  newJob,
  type Pending,
  runToEnd,
  stop,
  takeFirst,
} from "./queue-drive.ts";

export type QueueState = {
  deps: RunServiceDeps;
  execution: ExecuteDeps;
  active: Map<string, Active>;
  pending: Map<string, Pending[]>;
  completed: Map<string, Promise<void>>;
  followUps: Map<string, string[]>;
  held: ReturnType<typeof createHeldAnswers>;
};

export function createQueueState(
  deps: RunServiceDeps,
  execution: ExecuteDeps,
): QueueState {
  return {
    deps,
    execution,
    active: new Map(),
    pending: new Map(),
    completed: new Map(),
    followUps: new Map(),
    held: createHeldAnswers(),
  };
}

function takePending(state: QueueState, threadId: string): Pending | undefined {
  const list = state.pending.get(threadId);
  const first = list?.shift();
  if (!first) {
    state.pending.delete(threadId);
    return undefined;
  }
  if (list && list.length === 0) state.pending.delete(threadId);
  return first;
}

function startNow(state: QueueState, { job, answer, resolve }: Pending): void {
  const { deps, execution } = state;
  const { threadId } = job;
  const controller = new AbortController();
  const done = runToEnd(deps, execution, job, controller.signal, answer)
    .then((named) => enqueue(state, threadId, named, false))
    .finally(() => {
      if (state.active.get(threadId)?.job.runId === job.runId) {
        state.active.delete(threadId);
      }
      ended(deps, job);
      resolve();
      next(state, threadId);
    });
  state.active.set(threadId, { job, controller, done });
}

export function launch(
  state: QueueState,
  job: Job,
  answer: string | undefined,
): string {
  const { threadId } = job;
  const settled = Promise.withResolvers<void>();
  state.completed.set(job.runId, settled.promise);
  void settled.promise.finally(() => {
    if (state.completed.get(job.runId) === settled.promise) {
      state.completed.delete(job.runId);
    }
  });
  const entry: Pending = { job, answer, resolve: settled.resolve };
  if (state.active.has(threadId)) {
    state.pending.set(threadId, [
      ...(state.pending.get(threadId) ?? []),
      entry,
    ]);
    return job.runId;
  }
  startNow(state, entry);
  return job.runId;
}

export function start(
  state: QueueState,
  thread: string,
  agent: string,
  requester?: string | null,
  posted?: Job["posted"],
): string {
  const job = newJob(state.deps.db, state.followUps, [
    thread,
    agent,
    requester,
  ]);
  if (posted) job.posted = posted;
  return launch(state, job, undefined);
}

export function next(
  state: QueueState,
  threadId: string,
  posted?: Job["posted"],
): void {
  if (state.active.has(threadId)) return;
  const queued = takePending(state, threadId);
  if (queued) {
    startNow(state, queued);
    return;
  }
  if (
    state.held.release(threadId, (runId, answer) =>
      resume(state, runId, answer),
    )
  ) {
    return;
  }
  const agent = takeFirst(state.deps.db, state.followUps, threadId);
  if (agent !== undefined) start(state, threadId, agent, undefined, posted);
}

/** Continues a waiting run (with its answer); true if it now holds the thread. */
export function resume(
  state: QueueState,
  runId: string,
  answer?: string,
): boolean {
  const { deps, execution } = state;
  const job = jobOf(deps.db, runId);
  if (job.status !== "waiting") return false;
  // An open CLI turn waits on this run: it goes on where it stopped.
  const cli = execution.wakeups.has(runId);
  if (!cli && state.active.has(job.threadId)) {
    state.held.hold(job.threadId, runId, answer);
    return false;
  }
  resumeRun(deps.db, runId);
  if (cli) execution.wakeups.wake(runId, answer);
  else launch(state, job, answer);
  return !cli;
}

export function enqueue(
  state: QueueState,
  threadId: string,
  named: string[],
  byDefault = true,
): void {
  const agents = answering(state.deps.db, threadId, named, byDefault);
  state.followUps.set(
    threadId,
    joined(state.followUps.get(threadId) ?? [], agents),
  );
}

export async function cancel(
  state: QueueState,
  threadId: string,
  runId: string,
  line?: Line,
): Promise<void> {
  const { deps, execution } = state;
  const current = state.active.get(threadId);
  if (current?.job.runId === runId) {
    if (line !== "kept") state.followUps.delete(threadId);
    await stop(current);
    return;
  }
  const list = state.pending.get(threadId);
  const found = list?.find((entry) => entry.job.runId === runId);
  if (!found) return;
  const rest = list?.filter((entry) => entry !== found) ?? [];
  if (rest.length > 0) state.pending.set(threadId, rest);
  else state.pending.delete(threadId);
  if (line !== "kept") state.followUps.delete(threadId);
  finishRun(deps.db, found.job, { status: "cancelled" });
  execution.notify(found.job.workspaceId);
  ended(deps, found.job);
  found.resolve();
}

export function finished(state: QueueState, runId: string): Promise<void> {
  return state.completed.get(runId) ?? Promise.resolve();
}

export function idle(state: QueueState): Promise<void> {
  return allStopped(state.active);
}
