import type {
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeType,
} from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workflowRun, workflowStep } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { graphHash } from "./workflow-hash.ts";
import { finish } from "./workflow-outcome.ts";
import {
  type Context,
  type NodeOutcome,
  runFrom,
  type WorkflowRunDeps,
} from "./workflow-run.ts";

/**
 * Nodes that may run again after a restart cut them: they read, think or
 * wait. The others act outside (send, write, call): doing it twice could
 * repeat their effect, so the run stops there and says why.
 */
const resumable: readonly WorkflowNodeType[] = [
  "wait",
  "quarantine",
  "if",
  "read_file",
];

/** An agent re-runs only when it has no tools: nothing outside can be repeated. */
function resumableNode(node: WorkflowNode): boolean {
  if (node.type === "agent") return node.config.withTools === false;
  return resumable.includes(node.type);
}

type StepRow = typeof workflowStep.$inferSelect;

function outcomeOf(row: StepRow): NodeOutcome {
  const output = row.output ?? {};
  if (row.status === "skipped") return { status: "stop", output };
  return row.branch
    ? { status: "done", output, branch: row.branch }
    : { status: "done", output };
}

/** The executions a restart left running. */
export function unfinishedRuns(db: Database) {
  return db
    .select()
    .from(workflowRun)
    .where(eq(workflowRun.status, "running"))
    .all();
}

/** A run from before the fingerprint existed is taken as unchanged. */
function changedSinceStart(
  db: Database,
  input: { workflowRunId: string; graph: WorkflowGraph },
): boolean {
  const started = db
    .select({ graphHash: workflowRun.graphHash })
    .from(workflowRun)
    .where(eq(workflowRun.id, input.workflowRunId))
    .get()?.graphHash;
  return !!started && started !== graphHash(input.graph);
}

/** Stops a run that cannot go on, and fails the steps it left open. */
function interrupt(
  db: Database,
  workflowRunId: string,
  error: string,
  endedAt: Date,
  nodeId?: string,
): void {
  db.update(workflowStep)
    .set({ status: "failed", error, endedAt })
    .where(
      and(
        eq(workflowStep.workflowRunId, workflowRunId),
        nodeId
          ? eq(workflowStep.nodeId, nodeId)
          : inArray(workflowStep.status, ["running", "waiting"]),
      ),
    )
    .run();
  finish(db, workflowRunId, { status: "interrupted", error });
}

/**
 * Takes an execution up where a restart cut it: what its nodes left is read
 * back, a cut node that only reads or waits runs again (a wait for what is
 * left of it), and the run goes on to the end.
 */
export async function resumeWorkflow(
  deps: WorkflowRunDeps,
  input: {
    workflowRunId: string;
    workspaceId: string;
    triggerNodeId: string;
    graph: WorkflowGraph;
    signal: AbortSignal;
  },
) {
  const now = deps.now ?? (() => new Date());
  const steps = deps.db
    .select()
    .from(workflowStep)
    .where(eq(workflowStep.workflowRunId, input.workflowRunId))
    .all();
  if (changedSinceStart(deps.db, input)) {
    const locale = workspaceLocale(deps.db, input.workspaceId);
    const error = translate(locale, "runs:errors.workflowChanged");
    interrupt(deps.db, input.workflowRunId, error, now());
    return { workflowRunId: input.workflowRunId, status: "failed" as const };
  }
  const context: Context = {
    deps,
    now,
    workflowRunId: input.workflowRunId,
    workspaceId: input.workspaceId,
    signal: input.signal,
    results: new Map(),
    values: new Map(),
    graph: input.graph,
    resumedAt: new Map(),
  };
  for (const row of steps) {
    if (row.status === "done" || row.status === "skipped") {
      context.results.set(row.nodeId, outcomeOf(row));
      context.values.set(row.nodeId, row.output ?? {});
      continue;
    }
    const node = input.graph.nodes.find((entry) => entry.id === row.nodeId);
    const cut = row.status === "running" || row.status === "waiting";
    if (cut && node && resumableNode(node)) {
      context.resumedAt?.set(row.nodeId, row.startedAt);
      continue;
    }
    const locale = workspaceLocale(deps.db, input.workspaceId);
    const error = translate(locale, "runs:errors.workflowCut", {
      node: node?.label ?? row.nodeId,
    });
    interrupt(deps.db, input.workflowRunId, error, now(), row.nodeId);
    return { workflowRunId: input.workflowRunId, status: "failed" as const };
  }
  return runFrom(context, input.triggerNodeId);
}
