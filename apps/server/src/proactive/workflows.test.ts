// From an agent's proposal to messages: accept, schedule, launch (D-081).
import { workflowGraphSchema } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { newId } from "../db/id.ts";
import {
  member,
  message,
  schedule,
  thread,
  workflow,
  workflowProposal,
  workflowRun,
} from "../db/schema.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { workspaceWithMoka } from "./testing.ts";
import { createWorkflowService } from "./workflows.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const graph = workflowGraphSchema.parse({
  nodes: [
    { id: "morning", type: "schedule", config: { cron: "0 8 * * *" } },
    { id: "now", type: "manual", config: {} },
    {
      id: "review",
      type: "agent",
      config: {
        agent: "moka",
        input: "{{ morning.time }}",
        instructions: "Revue.",
      },
    },
    {
      id: "tell",
      type: "message",
      config: {
        agent: "moka",
        destination: { kind: "dm", human: "teo" },
        text: "{{ review.reply }}",
      },
    },
  ],
  edges: [
    { from: "morning", to: "review" },
    { from: "now", to: "review" },
    { from: "review", to: "tell" },
  ],
});

/** Moka proposed the graph; the model answers what `say` holds. */
async function proposed(say: { text: string }) {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([say]).model,
  });
  const { ws, humanId } = await workspaceWithMoka(server);
  const moka = server.db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, ws), eq(member.role, "agent")))
    .get();
  const proposalId = newId();
  server.db
    .insert(workflowProposal)
    .values({
      id: proposalId,
      workspaceId: ws,
      agentMemberId: moka?.id ?? "",
      name: "Revue du matin",
      description: "",
      graph,
      createdAt: new Date(),
    })
    .run();
  const service = createWorkflowService({
    ...server,
    registry: createSecretRegistry(),
    modelFactory: () => sequenceModel([say]).model,
    logger: pino({ level: "silent" }),
  });
  return { ws, humanId, mokaId: moka?.id ?? "", proposalId, service };
}

test("an accepted proposal is scheduled, then runs by hand and on time", async () => {
  const say = { text: "Salut." };
  const { ws, humanId, mokaId, proposalId, service } = await proposed(say);
  const accepted = service.accept({
    workspaceId: ws,
    proposalId,
    memberId: humanId,
  });
  expect(accepted).toMatchObject({ name: "Revue du matin", active: true });
  const [entry] = server.db.select().from(schedule).all();
  expect(entry).toMatchObject({
    refId: accepted.id,
    nodeId: "morning",
    cron: "0 8 * * *",
  });
  expect(() =>
    service.accept({ workspaceId: ws, proposalId, memberId: humanId }),
  ).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));

  say.text = "Tout va bien, sauf le disque.";
  const byHand = await service.launch({
    workspaceId: ws,
    workflowId: accepted.id,
    nodeId: "now",
    output: { by: "teo" },
    by: humanId,
  });
  expect(byHand.status).toBe("done");
  say.text = "NOTHING";
  await service.onDue({
    id: entry?.id ?? "",
    workspaceId: ws,
    kind: "workflow",
    refId: accepted.id,
    nodeId: "morning",
    payload: null,
    scheduledAt: new Date("2026-12-06T07:00:00Z"),
  });
  await vi.waitFor(() => {
    const open = server.db
      .select()
      .from(workflowRun)
      .where(eq(workflowRun.status, "running"))
      .all();
    expect(open).toEqual([]);
  });
  // What Teo sees: the agent's messages outside its hidden work threads.
  const sent = server.db
    .select({ body: message.bodyMd })
    .from(message)
    .innerJoin(thread, eq(thread.id, message.threadId))
    .where(
      and(eq(message.authorMemberId, mokaId), isNull(thread.workflowRunId)),
    )
    .all()
    .map((row) => row.body);
  expect(sent).toContain("Tout va bien, sauf le disque.");
  expect(sent).not.toContain("NOTHING");
  const row = server.db.select().from(workflow).get();
  expect(row?.updatedByMemberId).toBe(humanId);
});

const waitGraph = workflowGraphSchema.parse({
  nodes: [
    { id: "go", type: "manual", config: {} },
    { id: "pause", type: "wait", config: { minutes: 60 } },
  ],
  edges: [{ from: "go", to: "pause" }],
});

async function waitService(limits?: {
  maxPerWorkflow?: number;
  maxTotal?: number;
}) {
  server = await createSignedInApp();
  const { ws, humanId } = await workspaceWithMoka(server);
  const service = createWorkflowService({
    ...server,
    registry: createSecretRegistry(),
    modelFactory: () => sequenceModel([{ text: "" }]).model,
    logger: pino({ level: "silent" }),
    ...(limits ? { limits } : {}),
  });
  const saved = service.save(
    { workspaceId: ws, memberId: humanId },
    { name: "Pause", description: "", graph: waitGraph, active: true },
  );
  return { ws, humanId, service, saved };
}

test("too many in-flight runs are refused and deactivation stops the waiting one", async () => {
  const { ws, humanId, service, saved } = await waitService({
    maxPerWorkflow: 1,
    maxTotal: 1,
  });
  const input = { workspaceId: ws, workflowId: saved.id, output: {} };
  const first = service.launch(input);
  await expect(service.launch(input)).rejects.toMatchObject({
    code: "WORKFLOW_BUSY",
  });
  service.save(
    { workspaceId: ws, id: saved.id, memberId: humanId },
    { name: "Pause", description: "", graph: waitGraph, active: false },
  );
  expect((await first).status).toBe("interrupted");
  const row = server.db.select().from(workflowRun).get();
  expect(row?.status).toBe("interrupted");
  expect(row?.error).toContain("arrêtée");
});

test("deleting a workflow stops its in-flight wait", async () => {
  const { ws, service, saved } = await waitService();
  const removed = service.launch({
    workspaceId: ws,
    workflowId: saved.id,
    output: {},
  });
  service.remove(ws, saved.id);
  expect((await removed).status).toBe("interrupted");
  expect(server.db.select().from(workflowRun).all()).toEqual([]);
});

test("shutting down stops in-flight waits", async () => {
  const { ws, service, saved } = await waitService();
  const stopped = service.launch({
    workspaceId: ws,
    workflowId: saved.id,
    output: {},
  });
  service.shutdown();
  expect((await stopped).status).toBe("interrupted");
});

test("save and accept refuse node kinds the server cannot run", async () => {
  const { ws, humanId, service } = await waitService();
  const unsupported = workflowGraphSchema.parse({
    nodes: [
      { id: "go", type: "manual", config: {} },
      {
        id: "alert",
        type: "notify",
        config: { human: "teo", title: "Hi", body: "There" },
      },
    ],
    edges: [{ from: "go", to: "alert" }],
  });
  expect(() =>
    service.save(
      { workspaceId: ws, memberId: humanId },
      { name: "Notify", description: "", graph: unsupported, active: true },
    ),
  ).toThrow(expect.objectContaining({ code: "NODE_UNSUPPORTED" }));
  const proposalId = newId();
  server.db
    .insert(workflowProposal)
    .values({
      id: proposalId,
      workspaceId: ws,
      agentMemberId: server.db.select().from(member).get()?.id ?? "",
      name: "Notify",
      description: "",
      graph: unsupported,
      createdAt: new Date(),
    })
    .run();
  expect(() =>
    service.accept({ workspaceId: ws, proposalId, memberId: humanId }),
  ).toThrow(expect.objectContaining({ code: "NODE_UNSUPPORTED" }));
});

test("a scheduled run that waits gives the scheduler back at once", async () => {
  const { ws, humanId, proposalId, service } = await proposed({ text: "" });
  const slow = workflowGraphSchema.parse({
    nodes: [
      { id: "morning", type: "schedule", config: { cron: "0 8 * * *" } },
      { id: "pause", type: "wait", config: { minutes: 60 } },
    ],
    edges: [{ from: "morning", to: "pause" }],
  });
  server.db.update(workflowProposal).set({ graph: slow }).run();
  const accepted = service.accept({
    workspaceId: ws,
    proposalId,
    memberId: humanId,
  });
  await service.onDue({
    id: "due",
    workspaceId: ws,
    kind: "workflow",
    refId: accepted.id,
    nodeId: "morning",
    payload: null,
    scheduledAt: new Date("2026-12-06T07:00:00Z"),
  });
  // Recorded before the scheduler moves on, still waiting.
  const [run] = server.db.select().from(workflowRun).all();
  expect(run?.status).toBe("running");
});
