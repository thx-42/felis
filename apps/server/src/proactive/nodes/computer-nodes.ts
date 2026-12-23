import type { WorkflowNode } from "@felis/shared";
import { readSeatFile } from "../../agents/seat.ts";
import type { ComputerAccess } from "../../computers/access.ts";
import type { Database } from "../../db/database.ts";
import { AppError } from "../../errors.ts";
import { type AgentAction, authorize } from "../../permissions/authorize.ts";
import { scriptWithValues } from "../script-values.ts";
import type { NodeOutcome, NodeRun } from "../workflow-run.ts";
import { memberByHandle } from "./member-lookup.ts";

type BashNode = Extract<WorkflowNode, { type: "bash" }>;
type ReadFileNode = Extract<WorkflowNode, { type: "read_file" }>;

export type ComputerNodeDeps = {
  db: Database;
  /** Absent when no spawner is configured: these nodes then fail. */
  computers?: ComputerAccess | undefined;
};

const maxOutput = 100_000;
const maxBytes = 1_000_000;

/**
 * The computer of `agent`, once authorize() allows the action. A workflow
 * cannot stop to ask: an agent set to ask first fails with what to change.
 */
async function computerOf(
  deps: ComputerNodeDeps,
  workspaceId: string,
  agent: string,
  action: AgentAction,
): Promise<{ computers: ComputerAccess; memberId: string }> {
  const memberId = memberByHandle(deps.db, workspaceId, agent, "agent").id;
  const { header } = await readSeatFile(deps.db, memberId);
  const verdict = authorize({
    actorMemberId: memberId,
    targetMemberId: memberId,
    action,
    powers: deps.computers ? header : undefined,
  });
  if (verdict === "ask") {
    throw new AppError("NODE_NEEDS_APPROVAL", "runs:errors.nodeAsks", {
      params: { agent },
    });
  }
  if (verdict === "deny" || !deps.computers) {
    throw new AppError("FORBIDDEN", "runs:errors.nodeNoComputer", {
      params: { agent },
    });
  }
  return { computers: deps.computers, memberId };
}

/** Runs the script in the agent's computer; a failing exit code is a result. */
export async function runBashNode(
  deps: ComputerNodeDeps,
  run: NodeRun<BashNode>,
): Promise<NodeOutcome> {
  const { config } = run.node;
  const { computers, memberId } = await computerOf(
    deps,
    run.workspaceId,
    config.computer,
    "computer.exec",
  );
  const result = await computers.exec(memberId, {
    command: scriptWithValues(config.script, run.values),
    timeoutMs: config.timeoutSeconds * 1000,
  });
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
  return {
    status: "done",
    output: {
      output: output.slice(0, maxOutput),
      exit_code: String(result.exitCode),
    },
  };
}

/** Reads a text file of the agent's computer. */
export async function runReadFileNode(
  deps: ComputerNodeDeps,
  run: NodeRun<ReadFileNode>,
): Promise<NodeOutcome> {
  const { config } = run.node;
  const { computers, memberId } = await computerOf(
    deps,
    run.workspaceId,
    config.computer,
    "computer.read",
  );
  const read = await computers.readFile(memberId, {
    path: run.fill(config.path),
    maxBytes,
  });
  return { status: "done", output: { content: read.content } };
}
