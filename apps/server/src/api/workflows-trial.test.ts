// A dry run reads for real what it may, would do the rest, and changes nothing.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type WorkflowGraph,
  workflowGraphSchema,
  workflowTrialSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import {
  message,
  schedule,
  sensor,
  workflow,
  workflowRun,
  workflowStep,
} from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let http: Server | undefined;
afterEach(async () => {
  await server?.cleanup();
  if (http !== undefined) {
    const closing = http;
    http = undefined;
    await new Promise<void>((resolve) => {
      closing.closeAllConnections();
      closing.close(() => resolve());
    });
  }
});

/** A local server that records each request and answers "hello". */
async function localServer(): Promise<{
  base: string;
  received: Array<{ method: string; url: string }>;
}> {
  const received: Array<{ method: string; url: string }> = [];
  const instance = createServer((request, response) => {
    received.push({ method: request.method ?? "", url: request.url ?? "" });
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("hello");
  });
  http = instance;
  await new Promise<void>((resolve) => {
    instance.listen(0, "127.0.0.1", resolve);
  });
  const { port } = instance.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, received };
}

const readThenSay = (base: string) =>
  workflowGraphSchema.parse({
    nodes: [
      { id: "at", type: "schedule", config: { cron: "0 8 * * *" } },
      {
        id: "read",
        type: "http",
        config: { method: "GET", url: `${base}/data`, headers: {} },
      },
      {
        id: "say",
        type: "message",
        config: {
          agent: "moka",
          destination: { kind: "dm", human: "teo" },
          text: "Lu : {{ read.body }} ({{vault:token}})",
        },
      },
    ],
    edges: [
      { from: "at", to: "read" },
      { from: "read", to: "say" },
    ],
  });

async function saveGraph(ws: string, graph: WorkflowGraph, name: string) {
  const response = await server.browser.post(
    `/api/workspaces/${ws}/workflows`,
    { name, description: "", graph, active: true },
  );
  expect(response.status).toBe(201);
  const saved = (await response.json()) as { id: string };
  return saved.id;
}

const trial = (ws: string, id: string) =>
  server.browser.post(`/api/workspaces/${ws}/workflows/${id}/trial`, {});

test("a trial reads a GET for real, would send a message, and changes nothing", async () => {
  const { base, received } = await localServer();
  server = await createSignedInApp({
    workflowHttp: { allowPrivateHosts: true },
  });
  const { ws } = await workspaceWithMoka(server);
  server.vault.set(ws, "token", "s3cr3t-value");
  const id = await saveGraph(ws, readThenSay(base), "Cantine");
  const sensorId = newId();
  server.db
    .insert(sensor)
    .values({
      id: sensorId,
      workspaceId: ws,
      name: "Boîte",
      config: { kind: "webhook", secret: server.vault.set(ws, "hook", "x") },
      state: { lastUid: "7" },
      checkedAt: new Date("2026-12-20T08:00:00Z"),
      createdAt: new Date("2026-12-20T08:00:00Z"),
    })
    .run();
  const before = {
    workflow: server.db
      .select()
      .from(workflow)
      .where(eq(workflow.id, id))
      .get(),
    schedule: server.db.select().from(schedule).all(),
    sensor: server.db.select().from(sensor).all(),
    messages: server.db.select().from(message).all().length,
  };

  const response = await trial(ws, id);
  expect(response.status).toBe(200);
  const result = workflowTrialSchema.parse(await response.json());

  expect(received).toEqual([{ method: "GET", url: "/data" }]);
  expect(result.steps).toMatchObject([
    { nodeId: "at", status: "done" },
    {
      nodeId: "read",
      status: "done",
      output: { status: "200", body: "hello" },
    },
    {
      nodeId: "say",
      status: "would",
      inputs: { text: "Lu : hello ({{vault:token}})" },
    },
  ]);
  const raw = JSON.stringify(result);
  expect(raw).not.toContain("s3cr3t-value");
  expect(server.db.select().from(workflowRun).all()).toEqual([]);
  expect(server.db.select().from(workflowStep).all()).toEqual([]);
  expect(
    server.db.select().from(workflow).where(eq(workflow.id, id)).get(),
  ).toEqual(before.workflow);
  expect(server.db.select().from(schedule).all()).toEqual(before.schedule);
  expect(server.db.select().from(sensor).all()).toEqual(before.sensor);
  expect(server.db.select().from(message).all()).toHaveLength(before.messages);
});

test("a POST is only said, never sent to the server", async () => {
  const { base, received } = await localServer();
  server = await createSignedInApp({
    workflowHttp: { allowPrivateHosts: true },
  });
  const { ws } = await workspaceWithMoka(server);
  const graph = workflowGraphSchema.parse({
    nodes: [
      { id: "go", type: "manual", config: {} },
      {
        id: "write",
        type: "http",
        config: {
          method: "POST",
          url: `${base}/write`,
          headers: {},
          body: "x = {{ go.by }}",
        },
      },
    ],
    edges: [{ from: "go", to: "write" }],
  });
  const id = await saveGraph(ws, graph, "Écriture");
  const response = await trial(ws, id);
  expect(response.status).toBe(200);
  const result = workflowTrialSchema.parse(await response.json());
  expect(result.steps[1]).toMatchObject({
    nodeId: "write",
    status: "would",
    inputs: { url: `${base}/write`, body: "x = teo" },
  });
  expect(received).toEqual([]);
});

test("a non-member is refused the trial", async () => {
  server = await createSignedInApp();
  const { ws } = await workspaceWithMoka(server);
  const graph = workflowGraphSchema.parse({
    nodes: [{ id: "go", type: "manual", config: {} }],
    edges: [],
  });
  const id = await saveGraph(ws, graph, "Mien");
  const outsider = await server.signInSecondAccount();
  const response = await outsider.post(
    `/api/workspaces/${ws}/workflows/${id}/trial`,
    {},
  );
  expect(response.status).toBe(404);
});
