import {
  type WorkflowGraph,
  type WorkflowNode,
  type WorkflowNodeType,
  workflowNodeSchema,
} from "@felis/shared";
import { expect, test } from "vitest";
import {
  runWorkflowTrial,
  type TrialMode,
  trialMode,
} from "./workflow-trial.ts";

const configs: Record<WorkflowNodeType, Record<string, unknown>> = {
  schedule: { cron: "0 8 * * *" },
  mail: { sensor: "s" },
  webhook: { sensor: "s" },
  calendar: { sensor: "s" },
  manual: {},
  bash: { computer: "moka", script: "ls" },
  http: { url: "https://example.test/" },
  mcp: { server: "srv", tool: "t" },
  read_file: { computer: "moka", path: "a.txt" },
  if: { mode: "rule", value: "x", operator: "equals", expected: "x" },
  wait: { minutes: 5 },
  agent: { agent: "moka", input: "", instructions: "" },
  quarantine: { agent: "moka" },
  message: {
    agent: "moka",
    destination: { kind: "dm", human: "teo" },
    text: "x",
  },
  notify: { human: "teo", title: "t", body: "" },
  calendar_event: { sensor: "s", title: "t", start: "2026-12-23T10:00:00Z" },
};

const expected: Record<WorkflowNodeType, TrialMode> = {
  schedule: "real",
  mail: "real",
  webhook: "real",
  calendar: "real",
  manual: "real",
  bash: "would",
  http: "real",
  mcp: "would",
  read_file: "real",
  if: "real",
  wait: "would",
  agent: "would",
  quarantine: "would",
  message: "would",
  notify: "would",
  calendar_event: "would",
};

function sample(type: WorkflowNodeType): WorkflowNode {
  return workflowNodeSchema.parse({ id: "n", type, config: configs[type] });
}

function unknownTrial() {
  const unknown = {
    id: "future",
    type: "future",
    config: { text: "{{ go.by }}" },
  } as unknown as WorkflowNode;
  const graph = {
    nodes: [
      workflowNodeSchema.parse({ id: "go", type: "manual", config: {} }),
      unknown,
    ],
    edges: [{ from: "go", to: "future" }],
    comments: [],
    groups: [],
    drawings: [],
  } as unknown as WorkflowGraph;
  return runWorkflowTrial(
    { handlers: {}, signal: new AbortController().signal },
    {
      workspaceId: "ws",
      graph,
      trigger: { nodeId: "go", output: { by: "teo" } },
      locale: "fr",
    },
  );
}

test("every node kind has its trial rule, and an unknown kind is not run", async () => {
  for (const type of Object.keys(expected) as WorkflowNodeType[]) {
    expect(trialMode(sample(type))).toBe(expected[type]);
  }
  const post = workflowNodeSchema.parse({
    id: "p",
    type: "http",
    config: { method: "POST", url: "https://example.test/" },
  });
  const withBody = workflowNodeSchema.parse({
    id: "p",
    type: "http",
    config: { method: "GET", url: "https://example.test/", body: "" },
  });
  const asking = workflowNodeSchema.parse({
    id: "q",
    type: "if",
    config: { mode: "model", agent: "moka", question: "?" },
  });
  expect(trialMode(post)).toBe("would");
  expect(trialMode(withBody)).toBe("would");
  expect(trialMode(asking)).toBe("would");
  const result = await unknownTrial();
  expect(result.steps).toMatchObject([
    { nodeId: "go", status: "done" },
    { nodeId: "future", status: "would", inputs: { text: "teo" } },
  ]);
});
