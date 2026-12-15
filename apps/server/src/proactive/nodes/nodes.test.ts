import { ifNodeSchema, type WorkflowNode } from "@felis/shared";
import { describe, expect, it } from "vitest";
import { AppError } from "../../errors.ts";
import { fillTemplate } from "../workflow-graph.ts";
import type { NodeOutcome, NodeRun } from "../workflow-run.ts";
import { runIfRule } from "./if-node.ts";

type Values = ReadonlyMap<string, Readonly<Record<string, string>>>;
type IfConfig = Extract<WorkflowNode, { type: "if" }>["config"];

function makeRun<N extends WorkflowNode>(
  node: N,
  values: Values = new Map(),
): NodeRun<N> {
  return {
    node,
    workspaceId: "workspace",
    workflowRunId: "run",
    fill: (text) => fillTemplate(text, values),
    values,
    parents: [],
    signal: new AbortController().signal,
  };
}

async function catches(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("expected an AppError");
}

async function branch(
  config: IfConfig,
  values: Values = new Map(),
): Promise<NodeOutcome> {
  const node = ifNodeSchema.parse({ id: "check", type: "if", config });
  if (node.config.mode !== "rule") throw new Error("a rule is expected");
  return runIfRule(makeRun(node, values), node.config);
}

const ruleCases: Array<{
  operator: Extract<IfConfig, { mode: "rule" }>["operator"];
  value: string;
  expected: string;
  branch: "yes" | "no";
}> = [
  { operator: "equals", value: "  ok  ", expected: "ok", branch: "yes" },
  { operator: "equals", value: "ok", expected: "nope", branch: "no" },
  {
    operator: "contains",
    value: "disk 91% full",
    expected: "91%",
    branch: "yes",
  },
  {
    operator: "contains",
    value: "disk 40% full",
    expected: "91%",
    branch: "no",
  },
  {
    operator: "matches",
    value: "abc-123",
    expected: "^[a-z]+-\\d+$",
    branch: "yes",
  },
  { operator: "matches", value: "ABC", expected: "^[a-z]+$", branch: "no" },
  { operator: "gt", value: " 42 ", expected: "7", branch: "yes" },
  { operator: "gt", value: "3", expected: "7", branch: "no" },
  { operator: "lt", value: "3", expected: "7", branch: "yes" },
  { operator: "lt", value: "9", expected: "7", branch: "no" },
];

describe("if node (rule)", () => {
  it("branches yes or no on each operator", async () => {
    for (const { operator, value, expected, branch: side } of ruleCases) {
      const outcome = await branch({
        mode: "rule",
        value,
        operator,
        expected,
      });
      expect(outcome).toEqual({ status: "done", output: {}, branch: side });
    }
  });

  it("reads the value through fill", async () => {
    const outcome = await branch(
      {
        mode: "rule",
        value: "{{ stats.output }}",
        operator: "contains",
        expected: "91%",
      },
      new Map([["stats", { output: "disk 91% full" }]]),
    );
    expect(outcome).toEqual({ status: "done", output: {}, branch: "yes" });
  });

  it("refuses a bad pattern or a non-number", async () => {
    const pattern = await catches(
      branch({
        mode: "rule",
        value: "x",
        operator: "matches",
        expected: "(",
      }),
    );
    expect(pattern.code).toBe("IF_BAD_PATTERN");
    const number = await catches(
      branch({
        mode: "rule",
        value: "many",
        operator: "gt",
        expected: "7",
      }),
    );
    expect(number.code).toBe("IF_NOT_NUMBER");
  });
});
