// A run cut by a restart goes on where it stopped (tranche 8).
import { type WorkflowGraph, workflowGraphSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  member,
  workflow,
  workflowRun,
  workflowStep,
  workspace,
} from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { runWaitNode } from "./nodes/wait-node.ts";
import { graphHash } from "./workflow-hash.ts";
import { resumeWorkflow } from "./workflow-resume.ts";
import type { NodeHandlers } from "./workflow-run.ts";

let cleanup: () => Promise<void> = async () => undefined;
afterEach(() => cleanup());

const graph = workflowGraphSchema.parse({
  nodes: [
    { id: "start", type: "manual", config: {} },
    {
      id: "check",
      type: "if",
      config: {
        mode: "rule",
        value: "x",
        operator: "contains",
        expected: "x",
      },
    },
    { id: "pause", type: "wait", config: { minutes: 1 } },
    {
      id: "post",
      type: "message",
      config: {
        agent: "minou",
        destination: { kind: "room", roomId: "r" },
        text: "Fini",
      },
    },
  ],
  edges: [
    { from: "start", to: "check" },
    { from: "check", to: "pause", branch: "yes" },
    { from: "pause", to: "post" },
  ],
}) as WorkflowGraph;

const now = new Date("2026-12-05T10:00:00Z");

/** A run a restart left in `cut`, its earlier nodes done. */
async function cutRun(cut: "pause" | "post", startedAt: Date) {
  const base = await createTestDatabase();
  cleanup = base.cleanup;
  const { db } = base;
  const workspaceId = newId();
  const memberId = newId();
  const workflowId = newId();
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
      name: "Pause",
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
      startedAt,
    })
    .run();
  const done = (nodeId: string, branch?: "yes") =>
    db
      .insert(workflowStep)
      .values({
        workflowRunId: runId,
        nodeId,
        status: "done",
        output: {},
        branch: branch ?? null,
        startedAt,
        endedAt: startedAt,
      })
      .run();
  done("start");
  done("check", "yes");
  if (cut === "post") done("pause");
  db.insert(workflowStep)
    .values({ workflowRunId: runId, nodeId: cut, status: "running", startedAt })
    .run();
  return { db, workspaceId, runId };
}

function handlers(db: Database, posted: string[]): NodeHandlers {
  return {
    wait: (run) => runWaitNode({ db, now: () => now }, run),
    message: async ({ node }) => {
      posted.push(node.config.text);
      return { status: "done", output: {} };
    },
  };
}

test("a wait cut by a restart waits only what is left, then the run ends", async () => {
  // The minute-long wait began 59.95 seconds before now.
  const began = new Date(now.getTime() - 59_950);
  const { db, workspaceId, runId } = await cutRun("pause", began);
  const posted: string[] = [];
  const result = await resumeWorkflow(
    { db, handlers: handlers(db, posted), now: () => now },
    {
      workflowRunId: runId,
      workspaceId,
      triggerNodeId: "start",
      graph,
      signal: new AbortController().signal,
    },
  );
  expect(result.status).toBe("done");
  expect(posted).toEqual(["Fini"]);
});

test("a node that acts outside is not run twice: the run stops and says why", async () => {
  const { db, workspaceId, runId } = await cutRun("post", now);
  const posted: string[] = [];
  await resumeWorkflow(
    { db, handlers: handlers(db, posted), now: () => now },
    {
      workflowRunId: runId,
      workspaceId,
      triggerNodeId: "start",
      graph,
      signal: new AbortController().signal,
    },
  );
  expect(posted).toEqual([]);
  const row = db
    .select()
    .from(workflowRun)
    .where(eq(workflowRun.id, runId))
    .get();
  expect(row?.status).toBe("interrupted");
  expect(row?.error).toContain("redémarrage");
});

test("a run whose workflow was edited since does not resume", async () => {
  const { db, workspaceId, runId } = await cutRun("pause", now);
  db.update(workflowRun)
    .set({ graphHash: graphHash(graph) })
    .where(eq(workflowRun.id, runId))
    .run();
  const edited = structuredClone(graph);
  const post = edited.nodes.find((node) => node.type === "message");
  if (post?.type === "message") post.config.text = "Ailleurs";
  const posted: string[] = [];
  await resumeWorkflow(
    { db, handlers: handlers(db, posted), now: () => now },
    {
      workflowRunId: runId,
      workspaceId,
      triggerNodeId: "start",
      graph: edited,
      signal: new AbortController().signal,
    },
  );
  expect(posted).toEqual([]);
  const row = db
    .select()
    .from(workflowRun)
    .where(eq(workflowRun.id, runId))
    .get();
  expect(row?.status).toBe("interrupted");
  expect(row?.error).toContain("modifié");
});
