import {
  outputsOf,
  type SaveWorkflow,
  triggerTypes,
  type WorkflowGraph,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import { workflow } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import {
  type ActiveRunLimits,
  type ActiveRunRegistry,
  createActiveRuns,
  workflowBusy,
} from "./active-runs.ts";
import type { DueSchedule } from "./scheduler.ts";
import { workspaceIssues } from "./workflow-checks.ts";
import { type HandlerDeps, workflowHandlers } from "./workflow-handlers.ts";
import { resumeWorkflow, unfinishedRuns } from "./workflow-resume.ts";
import {
  type NodeHandlers,
  startWorkflow,
  type WorkflowRunDeps,
} from "./workflow-run.ts";
import {
  decideProposal,
  deleteWorkflow,
  pendingProposal,
  saveWorkflow,
  workflowIn,
} from "./workflow-store.ts";
import { trialWorkflow } from "./workflow-trial-run.ts";

export type WorkflowServiceDeps = HandlerDeps & {
  logger: Pick<Logger, "warn" | "error">;
  now?: () => Date;
  limits?: ActiveRunLimits | undefined;
};

type Decision = { workspaceId: string; proposalId: string; memberId: string };

type TrialInput = { workspaceId: string; workflowId: string; handle: string };

type LaunchInput = {
  workspaceId: string;
  workflowId: string;
  output: Record<string, string>;
  by?: string | undefined;
};

/** A launch by hand: from the manual trigger if there is one. */
type ByHand = {
  workspaceId: string;
  workflowId: string;
  /** The human's handle, which the trigger's `by` leaves. */
  handle: string;
  by: string;
};

function byHand(graph: WorkflowGraph, input: ByHand, now: Date) {
  const triggers = graph.nodes.filter((node) =>
    (triggerTypes as readonly string[]).includes(node.type),
  );
  const trigger =
    triggers.find((node) => node.type === "manual") ?? triggers[0];
  // What the trigger would have left, as far as a click can say.
  const known: Record<string, string> = {
    by: input.handle,
    time: now.toISOString(),
  };
  const output = Object.fromEntries(
    (trigger ? outputsOf(trigger) : []).map((field) => [
      field,
      known[field] ?? "",
    ]),
  );
  return { nodeId: trigger?.id, output };
}

/** Runs in the background; a started run records its own failure. */
function startInBackground(
  deps: WorkflowServiceDeps,
  launch: (input: LaunchInput) => Promise<unknown>,
  input: LaunchInput & { nodeId?: string | undefined },
): void {
  void launch(input).catch((error: unknown) => {
    deps.logger.error(
      {
        err: error,
        workspaceId: input.workspaceId,
        workflowId: input.workflowId,
      },
      "workflow launch failed",
    );
  });
}

/** Refuses a node kind this server has no handler for, instead of crashing at run time. */
function checkSupported(handlers: NodeHandlers, graph: WorkflowGraph): void {
  const unsupported = graph.nodes.find(
    (node) =>
      !(triggerTypes as readonly string[]).includes(node.type) &&
      typeof handlers[node.type] !== "function",
  );
  if (unsupported) {
    throw new AppError("NODE_UNSUPPORTED", "runs:errors.nodeUnsupported", {
      params: { node: unsupported.id },
    });
  }
}

/** A draft may stay unfinished; an active workflow must be able to run. */
function checkActive(
  db: WorkflowServiceDeps["db"],
  workspaceId: string,
  data: SaveWorkflow,
): void {
  if (!data.active) return;
  const locale = workspaceLocale(db, workspaceId);
  const issues = workspaceIssues(db, workspaceId, data.graph, locale);
  if (issues.length > 0) {
    throw new AppError("INVALID_REQUEST", "runs:errors.workflowIssues", {
      params: { issues: issues.join(" ") },
    });
  }
}

function recoverRuns(
  deps: WorkflowServiceDeps,
  run: WorkflowRunDeps,
  active: ReturnType<typeof createActiveRuns>,
): void {
  for (const row of unfinishedRuns(deps.db)) {
    const found = deps.db
      .select()
      .from(workflow)
      .where(eq(workflow.id, row.workflowId))
      .get();
    if (!found) continue;
    const tracked = {
      workflowId: row.workflowId,
      controller: new AbortController(),
    };
    const resume = () =>
      resumeWorkflow(run, {
        workflowRunId: row.id,
        workspaceId: found.workspaceId,
        triggerNodeId: row.triggerNodeId,
        graph: found.graph,
        signal: tracked.controller.signal,
      });
    void active
      .enter(tracked)
      .then(resume)
      .catch((error: unknown) => {
        deps.logger.error(
          { err: error, workflowRunId: row.id },
          "workflow resume failed",
        );
      })
      .finally(() => active.release(tracked));
  }
}

/** Records a run of the workflow from one of its triggers; `run` does it. */
function prepare(
  run: WorkflowRunDeps,
  input: LaunchInput & { nodeId?: string | undefined },
  signal: AbortSignal,
) {
  const { db } = run;
  const row = workflowIn(db, input.workspaceId, input.workflowId);
  const trigger = row.graph.nodes.find((node) =>
    input.nodeId === undefined
      ? (triggerTypes as readonly string[]).includes(node.type)
      : node.id === input.nodeId,
  );
  if (!trigger) throw new AppError("NOT_FOUND", "runs:errors.workflowNotFound");
  return startWorkflow(run, {
    workflowId: row.id,
    workspaceId: row.workspaceId,
    graph: row.graph,
    trigger: {
      nodeId: trigger.id,
      output: input.output,
      launchedByMemberId: input.by,
    },
    signal,
  });
}

/** Runs one trigger to the end, holding one of the registry's slots. */
async function launchRun(
  run: WorkflowRunDeps,
  active: ActiveRunRegistry,
  input: LaunchInput & { nodeId?: string | undefined },
) {
  const tracked = active.tryStart(input.workflowId);
  if (!tracked) throw workflowBusy();
  try {
    const started = prepare(run, input, tracked.controller.signal);
    return await started.run();
  } finally {
    active.release(tracked);
  }
}

/**
 * Records the run now and returns what starts it after the transaction commits.
 * With too many at work it waits for its turn: what fired it is not lost.
 */
function beginRun(
  deps: WorkflowServiceDeps,
  run: WorkflowRunDeps,
  active: ActiveRunRegistry,
  input: LaunchInput & { nodeId?: string | undefined },
) {
  const tracked = {
    workflowId: input.workflowId,
    controller: new AbortController(),
  };
  const started = prepare(run, input, tracked.controller.signal);
  return () => {
    void active
      .enter(tracked)
      .then(started.run)
      .catch((error: unknown) => {
        deps.logger.error(
          { err: error, workflowRunId: started.workflowRunId },
          "workflow run failed",
        );
      })
      .finally(() => active.release(tracked));
  };
}

export function createWorkflowService(deps: WorkflowServiceDeps) {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  const handlers = workflowHandlers(deps);
  const run: WorkflowRunDeps = { db, handlers, now };
  const active = createActiveRuns(deps.limits);
  const launch = (input: LaunchInput & { nodeId?: string | undefined }) =>
    launchRun(run, active, input);

  return {
    launch,
    begin: (input: LaunchInput & { nodeId?: string | undefined }) =>
      beginRun(deps, run, active, input),
    /** A dry run: nothing is recorded, sent or changed. */
    trial: (input: TrialInput) => trialWorkflow({ db, handlers, now }, input),
    /** At startup: the executions a restart cut go on (tranche 8). */
    recover: () => recoverRuns(deps, run, active),
    /** Stops every in-flight run (server shutdown). */
    shutdown: () => active.abortAll(),
    start: (input: ByHand) => {
      const row = workflowIn(db, input.workspaceId, input.workflowId);
      const from = byHand(row.graph, input, now());
      startInBackground(deps, launch, { ...input, ...from });
    },
    accept: (input: Decision) => {
      // As for a direct save: a sensor removed since the proposal stops it.
      const proposal = pendingProposal(db, input.workspaceId, input.proposalId);
      checkSupported(handlers, proposal.graph);
      checkActive(db, input.workspaceId, { ...proposal, active: true });
      const saved = decideProposal(db, input, true, now());
      if (!saved)
        throw new AppError("NOT_FOUND", "runs:errors.proposalNotFound");
      return saved;
    },
    decline: (input: Decision) => {
      decideProposal(db, input, false, now());
    },
    save: (input: Parameters<typeof saveWorkflow>[1], data: SaveWorkflow) => {
      checkSupported(handlers, data.graph);
      checkActive(db, input.workspaceId, data);
      const saved = saveWorkflow(db, input, data, now());
      if (!data.active) active.abortWorkflow(saved.id);
      return saved;
    },
    remove: (workspaceId: string, id: string) => {
      const removed = deleteWorkflow(db, workspaceId, id);
      active.abortWorkflow(id);
      return removed;
    },
    /**
     * Called by the scheduler when a timed trigger is due. Returns once the
     * run is recorded: one that waits must not hold the other schedules.
     */
    async onDue(due: DueSchedule): Promise<void> {
      if (due.kind !== "workflow") return;
      const row = workflowIn(db, due.workspaceId, due.refId);
      if (!row.active) return;
      beginRun(deps, run, active, {
        workspaceId: due.workspaceId,
        workflowId: due.refId,
        nodeId: due.nodeId ?? undefined,
        output: { time: due.scheduledAt.toISOString() },
      })();
    },
  };
}

export type WorkflowService = ReturnType<typeof createWorkflowService>;
