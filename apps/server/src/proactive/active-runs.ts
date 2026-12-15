import { AppError } from "../errors.ts";

/** One in-flight workflow execution and the controller that stops it. */
export type ActiveRun = {
  workflowId: string;
  controller: AbortController;
};

export type ActiveRunRegistry = {
  /** Starts tracking a run, or returns undefined when a limit is reached. */
  tryStart(workflowId: string): ActiveRun | undefined;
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

  const countOf = (workflowId: string): number => {
    let count = 0;
    for (const run of active) {
      if (run.workflowId === workflowId) count += 1;
    }
    return count;
  };

  const abort = (run: ActiveRun): void => {
    active.delete(run);
    run.controller.abort();
  };

  return {
    tryStart: (workflowId) => {
      if (active.size >= maxTotal) return undefined;
      if (countOf(workflowId) >= maxPerWorkflow) return undefined;
      const run = { workflowId, controller: new AbortController() };
      active.add(run);
      return run;
    },
    release: (run) => {
      active.delete(run);
    },
    abortWorkflow: (workflowId) => {
      for (const run of [...active]) {
        if (run.workflowId === workflowId) abort(run);
      }
    },
    abortAll: () => {
      for (const run of [...active]) abort(run);
    },
  };
}
