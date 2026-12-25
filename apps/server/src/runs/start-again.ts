import { retired } from "../agents/retired.ts";
import { writersIn } from "../chat/access.ts";
import { AppError } from "../errors.ts";
import { jobOf, type RunServiceDeps } from "./job.ts";
import type { createRunQueue } from "./queue.ts";
import type { createSignals } from "./signals.ts";

/** An agent removed from a room cannot be made to answer there again. */
function assertStillThere(
  db: RunServiceDeps["db"],
  { threadId, agentMemberId }: { threadId: string; agentMemberId: string },
): void {
  const gone = writersIn(db, threadId, [agentMemberId]).length === 0;
  if (gone || retired(db, agentMemberId)) {
    throw new AppError("RUN_NOT_RETRYABLE", "runs:errors.agentNoAccess");
  }
}

/** A turn started over: after a failure, or because its reply is not wanted. */
export function startsAgain(
  deps: RunServiceDeps,
  queue: ReturnType<typeof createRunQueue>,
  signals: ReturnType<typeof createSignals>,
) {
  const again = (runId: string, refused: readonly string[]) => {
    const previous = jobOf(deps.db, runId);
    assertStillThere(deps.db, previous);
    if (
      queue.runningIn(previous.threadId) ||
      refused.includes(previous.status)
    ) {
      throw new AppError("RUN_NOT_RETRYABLE", "runs:errors.runNotRetryable");
    }
    return previous;
  };
  const start = (job: ReturnType<typeof jobOf>) =>
    queue.start(job.threadId, job.agentMemberId, job.requester);
  return {
    retry: (runId: string): string => start(again(runId, ["done"])),
    /** A finished reply asked again, once `erase` took the first one away. */
    redo(runId: string, erase: () => void): string {
      const previous = again(runId, ["running", "waiting"]);
      erase();
      signals.notify(previous.workspaceId);
      return start(previous);
    },
  };
}
