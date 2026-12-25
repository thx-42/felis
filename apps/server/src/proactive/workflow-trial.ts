import {
  type Locale,
  outputsOf,
  triggerTypes,
  type WorkflowGraph,
  type WorkflowNode,
  type WorkflowTrial,
  type WorkflowTrialStep,
} from "@felis/shared";
import { AppError } from "../errors.ts";
import {
  fillTemplate,
  incoming,
  type NodeValues,
  reachableInOrder,
} from "./workflow-graph.ts";
import type {
  FiredTrigger,
  NodeHandlers,
  NodeOutcome,
  NodeRun,
} from "./workflow-run.ts";

export type TrialMode = "real" | "would";

/**
 * Whitelist of what a dry run may run for real: the trigger, pure rules, a
 * plain GET and a file read. Everything else, a kind added later included,
 * only says what it would do.
 */
export function trialMode(node: WorkflowNode): TrialMode {
  switch (node.type) {
    case "schedule":
    case "mail":
    case "webhook":
    case "calendar":
    case "manual":
      return "real";
    case "if":
      return node.config.mode === "rule" ? "real" : "would";
    case "http":
      return node.config.method === "GET" && node.config.body === undefined
        ? "real"
        : "would";
    case "read_file":
      return "real";
    case "bash":
    case "mcp":
    case "wait":
    case "agent":
    case "quarantine":
    case "message":
    case "notify":
    case "calendar_event":
      return "would";
    default:
      return "would";
  }
}

export type WorkflowTrialDeps = {
  handlers: NodeHandlers;
  signal: AbortSignal;
};

export type WorkflowTrialInput = {
  workspaceId: string;
  graph: WorkflowGraph;
  trigger: FiredTrigger;
  locale: Locale;
};

type TrialContext = {
  deps: WorkflowTrialDeps;
  workspaceId: string;
  graph: WorkflowGraph;
  values: Map<string, Record<string, string>>;
  outcomes: Map<string, NodeOutcome>;
  locale: Locale;
};

type NodeResult = { step: WorkflowTrialStep; outcome: NodeOutcome };

function fillDeep(value: unknown, fill: (text: string) => string): unknown {
  if (typeof value === "string") return fill(value);
  if (Array.isArray(value)) return value.map((entry) => fillDeep(entry, fill));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, fillDeep(entry, fill)]),
    );
  }
  return value;
}

/** The node's fields with references resolved; vault references stay as they are. */
function inputsOf(
  config: unknown,
  fill: (text: string) => string,
): Record<string, string> {
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    return {};
  }
  const inputs: Record<string, string> = {};
  for (const [key, value] of Object.entries(config)) {
    if (value === undefined) continue;
    const filled = fillDeep(value, fill);
    inputs[key] =
      typeof filled === "string" ? filled : (JSON.stringify(filled) ?? "");
  }
  return inputs;
}

function errorText(error: unknown, locale: Locale): string {
  if (error instanceof AppError) return error.messageIn(locale);
  return error instanceof Error ? error.message : String(error);
}

/** Whether a node follows: a parent went on and the branch fits, or is unknown. */
function followed(
  graph: WorkflowGraph,
  id: string,
  outcomes: ReadonlyMap<string, NodeOutcome>,
): boolean {
  const inRun = new Set(outcomes.keys());
  return incoming(graph, id, inRun).some((edge) => {
    const parent = outcomes.get(edge.from);
    if (parent?.status !== "done") return false;
    if (edge.branch === undefined) return true;
    return parent.branch === undefined || parent.branch === edge.branch;
  });
}

function nodeRun(
  context: TrialContext,
  node: WorkflowNode,
  parents: string[],
): NodeRun {
  const values: NodeValues = context.values;
  return {
    node,
    workspaceId: context.workspaceId,
    workflowRunId: "trial",
    fill: (text) => fillTemplate(text, values),
    values,
    parents,
    signal: context.deps.signal,
  };
}

async function executeReal(
  context: TrialContext,
  node: WorkflowNode,
  inputs: Record<string, string>,
): Promise<NodeResult> {
  try {
    const parents = incoming(
      context.graph,
      node.id,
      new Set(context.outcomes.keys()),
    ).map((edge) => edge.from);
    const handler = context.deps.handlers[node.type] as
      | ((run: NodeRun) => Promise<NodeOutcome>)
      | undefined;
    if (!handler) {
      throw new AppError("NODE_UNSUPPORTED", "runs:errors.nodeUnsupported", {
        params: { node: node.id },
      });
    }
    const outcome = await handler(nodeRun(context, node, parents));
    const branch = outcome.status === "done" ? (outcome.branch ?? null) : null;
    return {
      step: {
        nodeId: node.id,
        status: outcome.status === "done" ? "done" : "skipped",
        output: outcome.output,
        branch,
        inputs,
        error: null,
      },
      outcome,
    };
  } catch (error) {
    return {
      step: {
        nodeId: node.id,
        status: "failed",
        output: {},
        branch: null,
        inputs,
        error: errorText(error, context.locale),
      },
      outcome: { status: "stop", output: {} },
    };
  }
}

async function trialNode(
  context: TrialContext,
  node: WorkflowNode,
): Promise<NodeResult> {
  const inputs = inputsOf(node.config, (text) =>
    fillTemplate(text, context.values),
  );
  if (trialMode(node) === "would") {
    return {
      step: {
        nodeId: node.id,
        status: "would",
        output: {},
        branch: null,
        inputs,
        error: null,
      },
      outcome: { status: "done", output: {} },
    };
  }
  return executeReal(context, node, inputs);
}

function triggerStep(
  node: WorkflowNode | undefined,
  trigger: FiredTrigger,
  fill: (text: string) => string,
): WorkflowTrialStep {
  return {
    nodeId: trigger.nodeId,
    status: "done",
    output: trigger.output,
    branch: null,
    inputs: node ? inputsOf(node.config, fill) : {},
    error: null,
  };
}

/** Walks the graph like a run would, runs what the whitelist allows, saves nothing. */
export async function runWorkflowTrial(
  deps: WorkflowTrialDeps,
  input: WorkflowTrialInput,
): Promise<WorkflowTrial> {
  const { trigger } = input;
  const context: TrialContext = {
    deps,
    workspaceId: input.workspaceId,
    graph: input.graph,
    values: new Map([[trigger.nodeId, trigger.output]]),
    outcomes: new Map([
      [trigger.nodeId, { status: "done", output: trigger.output }],
    ]),
    locale: input.locale,
  };
  const triggerNode = input.graph.nodes.find(
    (node) => node.id === trigger.nodeId,
  );
  const steps: WorkflowTrialStep[] = [
    triggerStep(triggerNode, trigger, (text) =>
      fillTemplate(text, context.values),
    ),
  ];
  for (const node of reachableInOrder(input.graph, trigger.nodeId).slice(1)) {
    if (context.outcomes.has(node.id)) continue;
    if (!followed(input.graph, node.id, context.outcomes)) continue;
    const result = await trialNode(context, node);
    steps.push(result.step);
    context.outcomes.set(node.id, result.outcome);
    context.values.set(node.id, result.outcome.output);
    if (result.step.status === "failed") break;
  }
  return { steps };
}

/** The trigger a trial starts from, with what a click or the clock would give it. */
export function trialTrigger(
  graph: WorkflowGraph,
  handle: string,
  now: Date,
): FiredTrigger {
  const triggers = graph.nodes.filter((node) =>
    (triggerTypes as readonly string[]).includes(node.type),
  );
  const trigger =
    triggers.find((node) => node.type === "manual") ?? triggers[0];
  if (!trigger) {
    throw new AppError("NOT_FOUND", "runs:errors.workflowNotFound");
  }
  const known: Record<string, string> = {
    by: handle,
    time: now.toISOString(),
  };
  const output = Object.fromEntries(
    outputsOf(trigger).map((field) => [field, known[field] ?? ""]),
  );
  return { nodeId: trigger.id, output };
}
