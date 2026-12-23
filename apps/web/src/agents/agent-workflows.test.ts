import { type AgentChangeView, workflowGraphSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { handOver } from "./agent-workflows.ts";
import { deletedAgents } from "./agents-trash.tsx";

test("another agent takes over each step, and nobody else's", () => {
  const graph = workflowGraphSchema.parse({
    nodes: [
      {
        id: "t",
        type: "manual",
        position: { x: 0, y: 0 },
        config: {},
      },
      {
        id: "a",
        type: "agent",
        position: { x: 1, y: 0 },
        config: { agent: "minou", input: "minou", instructions: "Read it." },
      },
      {
        id: "s",
        type: "bash",
        position: { x: 2, y: 0 },
        config: { computer: "olive", script: "ls" },
      },
    ],
    edges: [],
  });
  const next = handOver(graph, "minou", "luna");
  expect(next.nodes[1]?.config).toMatchObject({
    agent: "luna",
    input: "minou",
  });
  expect(next.nodes[2]?.config).toMatchObject({ computer: "olive" });
  expect(graph.nodes[1]?.config).toMatchObject({ agent: "minou" });
});

test("the trash holds the agents deleted and not taken back", () => {
  const change = (
    id: string,
    agentId: string,
    status: AgentChangeView["status"],
    kind: AgentChangeView["kind"] = "retire",
  ): AgentChangeView => ({
    id,
    agentId,
    status,
    kind,
    chiefMemberId: "m",
    handle: agentId,
    name: agentId,
    personal: false,
    before: null,
    after: null,
    createdAt: "2026-12-23T10:00:00.000Z",
    decidedAt: null,
  });
  const gone = deletedAgents([
    change("4", "luna", "undone"),
    change("3", "minou", "applied"),
    change("2", "luna", "applied"),
    change("1", "tofu", "applied", "update"),
  ]);
  expect(gone.map((one) => one.id)).toEqual(["3"]);
});
