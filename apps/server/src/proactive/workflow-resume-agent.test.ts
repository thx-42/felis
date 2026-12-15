import { type WorkflowGraph, workflowGraphSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import {
  member,
  workflow,
  workflowRun,
  workflowStep,
  workspace,
} from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { resumeWorkflow } from "./workflow-resume.ts";
import type { NodeHandlers } from "./workflow-run.ts";

let cleanup: () => Promise<void> = async () => undefined;
afterEach(() => cleanup());

const now = new Date("2026-12-05T10:00:00Z");

function agentGraph(withTools: boolean) {
  return workflowGraphSchema.parse({
    nodes: [
      { id: "start", type: "manual", config: {} },
      {
        id: "review",
        type: "agent",
        config: { agent: "moka", input: "", instructions: "", withTools },
      },
      {
        id: "post",
        type: "message",
        config: {
          agent: "moka",
          destination: { kind: "room", roomId: "r" },
          text: "Fini",
        },
      },
    ],
    edges: [
      { from: "start", to: "review" },
      { from: "review", to: "post" },
    ],
  }) as WorkflowGraph;
}

async function cutAgentRun(withTools: boolean) {
  const base = await createTestDatabase();
  cleanup = base.cleanup;
  const { db } = base;
  const workspaceId = newId();
  const memberId = newId();
  const workflowId = newId();
  const graph = agentGraph(withTools);
  db.insert(workspace)
    .values({
      id: workspaceId,
      name: "M",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: now,
    })
    .run();
  db.insert(member)
    .values({ id: memberId, workspaceId, agentId: newId(), role: "agent" })
    .run();
  db.insert(workflow)
    .values({
      id: workflowId,
      workspaceId,
      name: "Agent",
      description: "",
      graph,
      updatedByMemberId: memberId,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const runId = newId();
  db.insert(workflowRun)
    .values({
      id: runId,
      workflowId,
      triggerNodeId: "start",
      status: "running",
      startedAt: now,
    })
    .run();
  db.insert(workflowStep)
    .values({
      workflowRunId: runId,
      nodeId: "start",
      status: "done",
      output: {},
      startedAt: now,
      endedAt: now,
    })
    .run();
  db.insert(workflowStep)
    .values({
      workflowRunId: runId,
      nodeId: "review",
      status: "running",
      startedAt: now,
    })
    .run();
  return { db, workspaceId, runId, graph };
}

function agentHandlers(called: string[], posted: string[]): NodeHandlers {
  return {
    agent: async () => {
      called.push("agent");
      return { status: "done" as const, output: { reply: "Fini" } };
    },
    message: async () => {
      posted.push("Fini");
      return { status: "done" as const, output: {} };
    },
  };
}

test("a tool-enabled agent cut by a restart is not run again", async () => {
  const {
    db,
    workspaceId,
    runId,
    graph: agentRunGraph,
  } = await cutAgentRun(true);
  const called: string[] = [];
  const posted: string[] = [];
  const result = await resumeWorkflow(
    { db, handlers: agentHandlers(called, posted), now: () => now },
    {
      workflowRunId: runId,
      workspaceId,
      triggerNodeId: "start",
      graph: agentRunGraph,
      signal: new AbortController().signal,
    },
  );
  expect(result.status).toBe("failed");
  expect(called).toEqual([]);
  expect(posted).toEqual([]);
  const row = db
    .select()
    .from(workflowRun)
    .where(eq(workflowRun.id, runId))
    .get();
  expect(row?.status).toBe("interrupted");
});

test("an agent cut by a restart resumes only when it has no tools", async () => {
  const {
    db,
    workspaceId,
    runId,
    graph: agentRunGraph,
  } = await cutAgentRun(false);
  const called: string[] = [];
  const posted: string[] = [];
  const result = await resumeWorkflow(
    { db, handlers: agentHandlers(called, posted), now: () => now },
    {
      workflowRunId: runId,
      workspaceId,
      triggerNodeId: "start",
      graph: agentRunGraph,
      signal: new AbortController().signal,
    },
  );
  expect(result.status).toBe("done");
  expect(called).toEqual(["agent"]);
  expect(posted).toEqual(["Fini"]);
});
