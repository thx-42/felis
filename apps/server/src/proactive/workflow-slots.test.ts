import { workflowGraphSchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { newId } from "../db/id.ts";
import { member, workflowProposal, workflowRun } from "../db/schema.ts";
import { pausing, waitGraph } from "./testing-workflows.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function waitService(limits?: Parameters<typeof pausing>[1]) {
  server = await createSignedInApp();
  return pausing(server, limits);
}

test("what fires while too many run waits for its turn, and is never lost", async () => {
  const { ws, humanId, service, saved } = await waitService({
    maxPerWorkflow: 1,
  });
  const quick = service.save(
    { workspaceId: ws, memberId: humanId },
    {
      name: "Court",
      description: "",
      graph: workflowGraphSchema.parse({
        nodes: [{ id: "go", type: "manual", config: {} }],
        edges: [],
      }),
      active: true,
    },
  );
  const fire = (workflowId: string) =>
    service.begin({ workspaceId: ws, workflowId, output: {} })();
  const statuses = (workflowId: string) =>
    server.db
      .select({ status: workflowRun.status })
      .from(workflowRun)
      .where(eq(workflowRun.workflowId, workflowId))
      .all()
      .map((row) => row.status);
  for (let sent = 0; sent < 3; sent += 1) fire(quick.id);
  await vi.waitFor(() =>
    expect(statuses(quick.id)).toEqual(["silent", "silent", "silent"]),
  );
  // A second one behind a long wait is recorded, then stopped with it.
  fire(saved.id);
  fire(saved.id);
  expect(statuses(saved.id)).toEqual(["running", "running"]);
  service.shutdown();
  await vi.waitFor(() =>
    expect(statuses(saved.id)).toEqual(["interrupted", "interrupted"]),
  );
});

test("a proposal older than the last edit is refused", async () => {
  const { ws, humanId, service, saved } = await waitService();
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), eq(member.role, "agent")))
      .get()?.id ?? "";
  const proposalId = newId();
  server.db
    .insert(workflowProposal)
    .values({
      id: proposalId,
      workspaceId: ws,
      workflowId: saved.id,
      agentMemberId: mokaId,
      name: "Pause",
      description: "",
      graph: waitGraph,
      createdAt: new Date(saved.updatedAt.getTime() - 1000),
    })
    .run();
  expect(() =>
    service.accept({ workspaceId: ws, proposalId, memberId: humanId }),
  ).toThrow(expect.objectContaining({ code: "WORKFLOW_STALE" }));
});
