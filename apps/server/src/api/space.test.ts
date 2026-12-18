// A human's own space: a workspace nobody else sees, where their agents follow.

import { createServer, type Server } from "node:http";
import {
  createAgentResponseSchema,
  meSchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import { message } from "../db/schema.ts";
import { runMessageNode } from "../proactive/nodes/message-node.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let home: string;
let models: Server;
let baseUrl: string;

beforeAll(async () => {
  models = createServer((_, response) =>
    response
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ data: [{ id: "demo" }] })),
  );
  await new Promise<void>((resolve) => models.listen(0, "127.0.0.1", resolve));
  const address = models.address();
  if (!address || typeof address === "string") throw new Error("No port.");
  baseUrl = `http://127.0.0.1:${address.port}/v1`;
});
afterAll(() => {
  models.close();
});

beforeEach(async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  home = (await workspaceWithMoka(server)).ws;
});
afterEach(() => server.cleanup());

async function openSpace() {
  const response = await server.browser.post("/api/me/space", {});
  expect(response.status).toBe(200);
  return workspaceSchema.parse(await response.json());
}

async function addPersonal() {
  const response = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  createAgentResponseSchema.parse(await response.json());
  await server.runs.idle();
}

async function agentsIn(workspaceId: string) {
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/sidebar`,
  );
  return sidebarSchema
    .parse(await response.json())
    .members.filter((entry) => entry.kind === "agent")
    .map((entry) => entry.handle);
}

test("is opened once and listed with no workspace", async () => {
  const space = await openSpace();
  expect((await openSpace()).id).toBe(space.id);
  const me = meSchema.parse(await (await server.browser.get("/api/me")).json());
  expect(me.workspaces.map((entry) => entry.id)).toEqual([home]);
});

test("holds its human's personal agents only, whenever they were born", async () => {
  const space = await openSpace();
  expect(await agentsIn(space.id)).toEqual([]);
  await addPersonal();
  expect(await agentsIn(space.id)).toEqual(["pixel"]);
});

test("lets a workflow of one's own write to oneself, at the agent's home", async () => {
  await addPersonal();
  const space = await openSpace();
  const send = (workspaceId: string) =>
    runMessageNode(
      { db: server.db, notify: () => {} },
      {
        node: {
          id: "tell",
          type: "message",
          config: {
            agent: "pixel",
            destination: { kind: "dm", human: "teo" },
            text: "Pense à tes papiers.",
          },
        },
        workspaceId,
        workflowRunId: "r",
        values: new Map(),
        fill: (text) => text,
        parents: [],
        signal: new AbortController().signal,
      },
    );
  const sent = await send(space.id);
  const body = server.db
    .select({ body: message.bodyMd })
    .from(message)
    .where(eq(message.id, String(sent.output.message_id)))
    .get()?.body;
  expect(body).toBe("Pense à tes papiers.");
  const read = await server.browser.get(
    `/api/threads/${sent.output.thread_id}/messages`,
  );
  expect(read.status).toBe(200);
});

test("sees an agent born there, for whoever skipped creating a workspace", async () => {
  const space = await openSpace();
  const added = await server.browser.post(
    `/api/workspaces/${space.id}/providers`,
    { preset: "openai-compatible", name: "local", baseUrl, apiKey: "sk-x" },
  );
  expect(added.status).toBe(201);
  const born = await server.browser.post(
    `/api/workspaces/${space.id}/agents/birth`,
    { personal: true, provider: "local", model: "demo" },
  );
  expect(born.status).toBe(201);
  await server.runs.idle();
  expect(await agentsIn(space.id)).toHaveLength(1);
});

test("one's space opens in the browser's time zone, else the first workspace's", async () => {
  const opened = await server.browser.post("/api/me/space", {
    timezone: "Asia/Tokyo",
  });
  expect(workspaceSchema.parse(await opened.json()).timezone).toBe(
    "Asia/Tokyo",
  );
});

test("an unknown browser time zone falls back on the first workspace's", async () => {
  const opened = await server.browser.post("/api/me/space", {
    timezone: "Nowhere/Land",
  });
  expect(opened.status).toBe(200);
  expect(workspaceSchema.parse(await opened.json()).timezone).toBe(
    "Europe/Paris",
  );
});
