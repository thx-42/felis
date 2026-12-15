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
import type { DueSchedule } from "./scheduler.ts";
import { workspaceIssues } from "./workflow-checks.ts";
import { type HandlerDeps, workflowHandlers } from "./workflow-handlers.ts";
import { resumeWorkflow, unfinishedRuns } from "./workflow-resume.ts";
import { startWorkflow, type WorkflowRunDeps } from "./workflow-run.ts";
import {
  decideProposal,
  deleteWorkflow,
  pendingProposal,
  saveWorkflow,
  workflowIn,
} from "./workflow-store.ts";

export type WorkflowServiceDeps = HandlerDeps & {
  logger: Pick<Logger, "warn" | "error">;
  now?: () => Date;
};

type Decision = { workspaceId: string; proposalId: string; memberId: string };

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

/** Goes on with a recorded run; its failure is in the run itself. */
function runInBackground(
  deps: WorkflowServiceDeps,
  started: { workflowRunId: string; run: () => Promise<unknown> },
): void {
  void started.run().catch((error: unknown) => {
    deps.logger.error(
      { err: error, workflowRunId: started.workflowRunId },
      "workflow run failed",
    );
  });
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

function recoverRuns(deps: WorkflowServiceDeps, run: WorkflowRunDeps): void {
  for (const row of unfinishedRuns(deps.db)) {
    const found = deps.db
      .select()
      .from(workflow)
      .where(eq(workflow.id, row.workflowId))
      .get();
    if (!found) continue;
    void resumeWorkflow(run, {
      workflowRunId: row.id,
      workspaceId: found.workspaceId,
      triggerNodeId: row.triggerNodeId,
      graph: found.graph,
      signal: new AbortController().signal,
    }).catch((error: unknown) => {
      deps.logger.error(
        { err: error, workflowRunId: row.id },
        "workflow resume failed",
      );
    });
  }
}

/** Records a run of the workflow from one of its triggers; `run` does it. */
function prepare(
  run: WorkflowRunDeps,
  input: LaunchInput & { nodeId?: string | undefined },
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
    signal: new AbortController().signal,
  });
}

export function createWorkflowService(deps: WorkflowServiceDeps) {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  const handlers = workflowHandlers(deps);
  const run: WorkflowRunDeps = { db, handlers, now };

  /** Runs the workflow from one of its triggers, to the end. */
  const launch = (input: LaunchInput & { nodeId?: string | undefined }) =>
    prepare(run, input).run();

  return {
    launch,
    /**
     * Records the run now, in the caller's transaction if there is one, and
     * returns what starts it in the background once that is committed.
     */
    begin: (input: LaunchInput & { nodeId?: string | undefined }) => {
      const started = prepare(run, input);
      return () => runInBackground(deps, started);
    },
    /** At startup: the executions a restart cut go on (tranche 8). */
    recover: () => recoverRuns(deps, run),
    start: (input: ByHand) => {
      const row = workflowIn(db, input.workspaceId, input.workflowId);
      const from = byHand(row.graph, input, now());
      startInBackground(deps, launch, { ...input, ...from });
    },
    accept: (input: Decision) => {
      // As for a direct save: a sensor removed since the proposal stops it.
      const proposal = pendingProposal(db, input.workspaceId, input.proposalId);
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
      checkActive(db, input.workspaceId, data);
      return saveWorkflow(db, input, data, now());
    },
    remove: (workspaceId: string, id: string) =>
      deleteWorkflow(db, workspaceId, id),
    /**
     * Called by the scheduler when a timed trigger is due. Returns once the
     * run is recorded: one that waits must not hold the other schedules.
     */
    async onDue(due: DueSchedule): Promise<void> {
      if (due.kind !== "workflow") return;
      const row = workflowIn(db, due.workspaceId, due.refId);
      if (!row.active) return;
      startInBackground(deps, launch, {
        workspaceId: due.workspaceId,
        workflowId: due.refId,
        nodeId: due.nodeId ?? undefined,
        output: { time: due.scheduledAt.toISOString() },
      });
    },
  };
}

export type WorkflowService = ReturnType<typeof createWorkflowService>;
