import type { ExecuteDeps, Job } from "./execute.ts";
import type { RunServiceDeps } from "./job.ts";
import { type Line, newJob } from "./queue-drive.ts";
import {
  cancel,
  createQueueState,
  enqueue,
  finished,
  idle,
  launch,
  next,
  resume,
} from "./queue-runs.ts";

export type { Line } from "./queue-drive.ts";

/** One run at a time per thread; messages sent meanwhile get the next one. */
export function createRunQueue(deps: RunServiceDeps, execution: ExecuteDeps) {
  const state = createQueueState(deps, execution);
  const { active } = state;

  const startJob = (thread: string, agent: string, requester?: string | null) =>
    launch(
      state,
      newJob(deps.db, state.followUps, [thread, agent, requester]),
      undefined,
    );

  const respond = (
    threadId: string,
    named: string[] = [],
    posted?: Job["posted"],
  ): void => {
    enqueue(state, threadId, named);
    next(state, threadId, posted);
  };

  return {
    start: startJob,
    respond,
    resume: (runId: string, answer?: string) => resume(state, runId, answer),
    runningIn: (threadId: string) => active.get(threadId)?.job.runId,
    /** Resolves once the thread's current run stopped. */
    stopped: async (threadId: string) => active.get(threadId)?.done,
    /** Resolves once this run ended, whether it was active or queued. */
    finished: (runId: string) => finished(state, runId),
    cancel: (threadId: string, runId: string, line?: Line) =>
      cancel(state, threadId, runId, line),
    idle: () => idle(state),
  };
}
