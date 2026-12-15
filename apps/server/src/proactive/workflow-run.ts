import type {
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeType,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { workflowRun, workflowStep } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  fillTemplate,
  incoming,
  type NodeValues,
  reachableInOrder,
} from "./workflow-graph.ts";
import { graphHash } from "./workflow-hash.ts";

/** What a node did: its fields for the next ones, or why its branch stops. */
export type NodeOutcome =
  | { status: "done"; output: Record<string, string>; branch?: "yes" | "no" }
  /** Nothing more to do on this branch, such as an agent with nothing to say. */
  | { status: "stop"; output: Record<string, string> };

export type NodeRun<N extends WorkflowNode = WorkflowNode> = {
  node: N;
  workspaceId: string;
  workflowRunId: string;
  /** Replaces `{{ node.field }}` with what earlier nodes left. */
  fill(text: string): string;
  values: NodeValues;
  /** The nodes of this run that lead to this one. */
  parents: string[];
  signal: AbortSignal;
  /** When the node first started: earlier than now once resumed. */
  startedAt?: Date | undefined;
};

/** One handler per kind of node; a trigger has none (it fired already). */
export type NodeHandlers = {
  [K in WorkflowNodeType]?: (
    run: NodeRun<Extract<WorkflowNode, { type: K }>>,
  ) => Promise<NodeOutcome>;
};

export type FiredTrigger = {
  nodeId: string;
  /** The trigger's fields, such as a mail's raw content. */
  output: Record<string, string>;
  launchedByMemberId?: string | undefined;
};

export type WorkflowRunDeps = {
  db: Database;
  handlers: NodeHandlers;
  now?: () => Date;
};

type Step = typeof workflowStep.$inferInsert;

function saveStep(db: Database, step: Step): void {
  db.insert(workflowStep)
    .values(step)
    .onConflictDoUpdate({
      target: [workflowStep.workflowRunId, workflowStep.nodeId],
      set: step,
    })
    .run();
}

async function runNode(
  deps: WorkflowRunDeps,
  run: NodeRun,
): Promise<NodeOutcome> {
  const handler = deps.handlers[run.node.type] as
    | ((run: NodeRun) => Promise<NodeOutcome>)
    | undefined;
  if (!handler) {
    throw new AppError("NODE_UNSUPPORTED", "runs:errors.nodeUnsupported", {
      params: { node: run.node.id },
    });
  }
  return handler(run);
}

/** Whether a node runs: one of its links comes from a parent that went on. */
function followed(
  graph: WorkflowGraph,
  id: string,
  results: ReadonlyMap<string, NodeOutcome>,
): boolean {
  const inRun = new Set(results.keys());
  return incoming(graph, id, inRun).some((edge) => {
    const parent = results.get(edge.from);
    if (parent?.status !== "done") return false;
    return edge.branch === undefined || edge.branch === parent.branch;
  });
}

export type Context = {
  deps: WorkflowRunDeps;
  now: () => Date;
  workflowRunId: string;
  workspaceId: string;
  signal: AbortSignal;
  results: Map<string, NodeOutcome>;
  values: Map<string, Record<string, string>>;
  graph: WorkflowGraph;
  /** Nodes cut by a restart, resumed: when they first started. */
  resumedAt?: Map<string, Date>;
};

/** Runs one node and records its step; throws the node's error after recording it. */
async function step(
  context: Context,
  node: WorkflowNode,
): Promise<NodeOutcome> {
  const { deps, now, workflowRunId, values } = context;
  const startedAt = context.resumedAt?.get(node.id) ?? now();
  saveStep(deps.db, {
    workflowRunId,
    nodeId: node.id,
    status: "running",
    startedAt,
  });
  try {
    const outcome = await runNode(deps, {
      node,
      workspaceId: context.workspaceId,
      workflowRunId,
      fill: (text) => fillTemplate(text, values),
      values,
      parents: incoming(
        context.graph,
        node.id,
        new Set(context.results.keys()),
      ).map((edge) => edge.from),
      signal: context.signal,
      startedAt,
    });
    context.results.set(node.id, outcome);
    values.set(node.id, outcome.output);
    saveStep(deps.db, {
      workflowRunId,
      nodeId: node.id,
      status: outcome.status === "done" ? "done" : "skipped",
      output: outcome.output,
      branch: outcome.status === "done" ? (outcome.branch ?? null) : null,
      startedAt,
      endedAt: now(),
    });
    return outcome;
  } catch (error) {
    saveStep(deps.db, {
      workflowRunId,
      nodeId: node.id,
      status: "failed",
      error: errorText(error),
      startedAt,
      endedAt: now(),
    });
    throw error;
  }
}

function begin(
  deps: WorkflowRunDeps,
  input: { workflowId: string; graph: WorkflowGraph; trigger: FiredTrigger },
  now: () => Date,
): string {
  const id = newId();
  const { trigger } = input;
  deps.db
    .insert(workflowRun)
    .values({
      id,
      workflowId: input.workflowId,
      graphHash: graphHash(input.graph),
      triggerNodeId: trigger.nodeId,
      launchedByMemberId: trigger.launchedByMemberId ?? null,
      status: "running",
      startedAt: now(),
    })
    .run();
  saveStep(deps.db, {
    workflowRunId: id,
    nodeId: trigger.nodeId,
    status: "done",
    output: trigger.output,
    startedAt: now(),
    endedAt: now(),
  });
  return id;
}

/**
 * Runs a workflow from the trigger that fired, node after node, and records
 * each step. A failed node stops the whole run; a stopped one, its branch.
 */
type ExecuteInput = {
  workflowId: string;
  workspaceId: string;
  graph: WorkflowGraph;
  trigger: FiredTrigger;
  signal: AbortSignal;
};

type RunResult = {
  workflowRunId: string;
  status: "done" | "silent" | "failed";
};

/**
 * Records the run and its trigger now, synchronously, so a caller can do it in
 * the same transaction as what made it fire. `run` then goes through the nodes;
 * a restart before it resumes the run from its trigger.
 */
export function startWorkflow(
  deps: WorkflowRunDeps,
  input: ExecuteInput,
): { workflowRunId: string; run: () => Promise<RunResult> } {
  const now = deps.now ?? (() => new Date());
  const { trigger } = input;
  const context: Context = {
    deps,
    now,
    workflowRunId: begin(deps, input, now),
    workspaceId: input.workspaceId,
    signal: input.signal,
    results: new Map([
      [trigger.nodeId, { status: "done", output: trigger.output }],
    ]),
    values: new Map([[trigger.nodeId, trigger.output]]),
    graph: input.graph,
  };
  return {
    workflowRunId: context.workflowRunId,
    run: () => runFrom(context, trigger.nodeId),
  };
}

export async function executeWorkflow(
  deps: WorkflowRunDeps,
  input: ExecuteInput,
): Promise<RunResult> {
  return startWorkflow(deps, input).run();
}

/** Runs the nodes after the trigger that have not run yet, to the end. */
export async function runFrom(
  context: Context,
  triggerNodeId: string,
): Promise<RunResult> {
  const { deps, now, workflowRunId } = context;
  let sent = [...context.results].some(
    ([id, outcome]) => outcome.status === "done" && isOutputId(context, id),
  );
  for (const node of reachableInOrder(context.graph, triggerNodeId).slice(1)) {
    if (context.results.has(node.id)) continue;
    if (!followed(context.graph, node.id, context.results)) continue;
    try {
      const outcome = await step(context, node);
      if (outcome.status === "done" && isOutput(node)) sent = true;
    } catch (error) {
      finish(deps.db, workflowRunId, {
        status: "failed",
        error: errorText(error),
        endedAt: now(),
      });
      return { workflowRunId, status: "failed" };
    }
  }
  const status = sent ? "done" : "silent";
  finish(deps.db, workflowRunId, { status, endedAt: now() });
  return { workflowRunId, status };
}

function isOutputId(context: Context, id: string): boolean {
  const node = context.graph.nodes.find((entry) => entry.id === id);
  return node !== undefined && isOutput(node);
}

const outputTypes: readonly WorkflowNodeType[] = [
  "message",
  "notify",
  "calendar_event",
];
const isOutput = (node: WorkflowNode) => outputTypes.includes(node.type);

export function errorText(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

export function finish(
  db: Database,
  id: string,
  set: Partial<typeof workflowRun.$inferInsert>,
): void {
  db.update(workflowRun)
    .set(set)
    .where(and(eq(workflowRun.id, id), eq(workflowRun.status, "running")))
    .run();
}
