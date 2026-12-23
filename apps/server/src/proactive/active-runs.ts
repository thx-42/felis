import { AppError } from "../errors.ts";

/** One in-flight workflow execution and the controller that stops it. */
export type ActiveRun = {
  workflowId: string;
  controller: AbortController;
};

export type ActiveRunRegistry = {
  /** Starts tracking a run, or returns undefined when a limit is reached. */
  tryStart(workflowId: string): ActiveRun | undefined;
  /** Tracks a run already recorded, and resolves when its turn comes. */
  enter(run: ActiveRun): Promise<void>;
  release(run: ActiveRun): void;
  /** Stops every run of one workflow, freeing their slots at once. */
  abortWorkflow(workflowId: string): void;
  abortAll(): void;
};

export type ActiveRunLimits = {
  maxPerWorkflow?: number | undefined;
  maxTotal?: number | undefined;
};

const defaultPerWorkflow = 4;
const defaultTotal = 20;

export function workflowBusy(): AppError {
  return new AppError("WORKFLOW_BUSY", "runs:errors.workflowBusy");
}

export function createActiveRuns(
  limits: ActiveRunLimits = {},
): ActiveRunRegistry {
  const maxPerWorkflow = limits.maxPerWorkflow ?? defaultPerWorkflow;
  const maxTotal = limits.maxTotal ?? defaultTotal;
  const active = new Set<ActiveRun>();
  /** Recorded runs without a place yet, first come first served. */
  const waiting = new Map<ActiveRun, () => void>();

  const hasRoom = (workflowId: string): boolean =>
    active.size < maxTotal &&
    [...active].filter((run) => run.workflowId === workflowId).length <
      maxPerWorkflow;

  const release = (run: ActiveRun): void => {
    active.delete(run);
    for (const [next, go] of waiting) {
      if (!hasRoom(next.workflowId)) continue;
      waiting.delete(next);
      active.add(next);
      go();
    }
  };

  const abort = (run: ActiveRun): void => {
    run.controller.abort();
    // One that waits is let go: it sees it was stopped, and records it.
    waiting.get(run)?.();
    waiting.delete(run);
    release(run);
  };

  const tracked = () => [...active, ...waiting.keys()];

  return {
    tryStart: (workflowId) => {
      if (!hasRoom(workflowId)) return undefined;
      const run = { workflowId, controller: new AbortController() };
      active.add(run);
      return run;
    },
    enter: async (run) => {
      if (hasRoom(run.workflowId)) {
        active.add(run);
        return;
      }
      await new Promise<void>((go) => waiting.set(run, go));
    },
    release,
    abortWorkflow: (workflowId) => {
      for (const run of tracked()) {
        if (run.workflowId === workflowId) abort(run);
      }
    },
    abortAll: () => {
      for (const run of tracked()) abort(run);
    },
  };
}
