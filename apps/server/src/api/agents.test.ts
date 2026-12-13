import { readFile } from "node:fs/promises";
import {
  agentAppearanceSchema,
  agentDetailSchema,
  agentsSchema,
  createAgentResponseSchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { parseAgentFile } from "../agents/agent-file.ts";
import { agentFilePath } from "../agents/agent-store.ts";
import { newId } from "../db/id.ts";
import { channel, provider } from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";

const appearance = agentAppearanceSchema.parse({ hue: 24, pattern: "stripes" });
const spotted = agentAppearanceSchema.parse({ hue: 120, pattern: "spots" });
const minou = {
  handle: "minou",
  name: "Minou",
  description: "Assistant généraliste",
  appearance,
  provider: "openrouter",
  model: "deepseek-v4.1-flash",
  body: "Tu es Minou.\n",
};
const felix = { ...minou, handle: "felix", name: "Félix" };

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;

beforeEach(async () => {
  server = await createSignedInApp();
  const response = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  workspaceId = workspaceSchema.parse(await response.json()).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "openrouter",
      name: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKeyRef: "{{vault:openrouter}}",
    })
    .run();
});

afterEach(async () => {
  await server.cleanup();
});

function createAgent(body: unknown) {
  return server.browser.post(`/api/workspaces/${workspaceId}/agents`, body);
}

function updateAgent(id: string, body: unknown) {
  return server.browser.get(`/api/agents/${id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("creates the first agent with its file, #général and a welcome thread", async () => {
  const response = await createAgent(minou);
  expect(response.status).toBe(201);
  const created = createAgentResponseSchema.parse(await response.json());
  expect(created.channelId).toBeTruthy();
  expect(created.threadId).toBeTruthy();

  const path = agentFilePath(server.dataDir, workspaceId, "minou");
  expect(parseAgentFile(await readFile(path, "utf8"))).toEqual({
    header: {
      handle: "minou",
      provider: "openrouter",
      model: "deepseek-v4.1-flash",
      name: "Minou",
      description: "Assistant généraliste",
      appearance,
    },
    body: "Tu es Minou.\n",
  });

  const sidebar = sidebarSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sidebar`)
    ).json(),
  );
  expect(sidebar.rooms).toHaveLength(1);
  expect(sidebar.rooms[0]).toMatchObject({
    id: created.channelId,
    name: "général",
    mainThreadId: created.threadId,
    threads: [],
  });
  const agentMember = sidebar.members.find((entry) => entry.kind === "agent");
  expect(agentMember).toMatchObject({
    handle: "minou",
    displayName: "Minou",
    agentId: created.id,
    appearance,
    description: "Assistant généraliste",
  });
  expect(sidebar.rooms[0]?.principalAgentMemberId).toBe(agentMember?.id);
  expect(sidebar.members).toContainEqual(
    expect.objectContaining({ kind: "human", handle: "teo" }),
  );
});

test("gives a workspace that has no room one, led by its first agent", async () => {
  // A workspace made before rooms were made with it.
  server.db.delete(channel).where(eq(channel.workspaceId, workspaceId)).run();
  const created = createAgentResponseSchema.parse(
    await (await createAgent(minou)).json(),
  );
  expect(created.channelId).toBeTruthy();
  expect(created.threadId).toBeTruthy();
});

test("adds a second agent without creating another room", async () => {
  expect((await createAgent(minou)).status).toBe(201);
  expect((await createAgent(felix)).status).toBe(201);
  const sidebar = sidebarSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sidebar`)
    ).json(),
  );
  expect(sidebar.rooms).toHaveLength(1);
  expect(
    sidebar.members.filter((entry) => entry.kind === "agent"),
  ).toHaveLength(2);
});

test("refuses a handle already taken by a human and leaves no file", async () => {
  const response = await createAgent({ ...minou, handle: "teo" });
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "HANDLE_TAKEN" });
  await expect(
    readFile(agentFilePath(server.dataDir, workspaceId, "teo"), "utf8"),
  ).rejects.toThrow();
});

test("refuses an unknown provider and leaves no file", async () => {
  const response = await createAgent({ ...minou, provider: "absent" });
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ code: "UNKNOWN_PROVIDER" });
  await expect(
    readFile(agentFilePath(server.dataDir, workspaceId, "minou"), "utf8"),
  ).rejects.toThrow();
});

test("lists every agent of the user and reads one back", async () => {
  const created = createAgentResponseSchema.parse(
    await (await createAgent(minou)).json(),
  );
  await server.runs.idle();
  const list = agentsSchema.parse(
    await (await server.browser.get("/api/agents")).json(),
  );
  expect(list.agents).toEqual([
    {
      id: created.id,
      workspaceId,
      handle: "minou",
      name: "Minou",
      title: "",
      description: "Assistant généraliste",
      appearance,
      bannerUrl: null,
      provider: "openrouter",
      model: "deepseek-v4.1-flash",
      busy: false,
      memberSince: expect.any(String),
    },
  ]);
  const detail = agentDetailSchema.parse(
    await (await server.browser.get(`/api/agents/${created.id}`)).json(),
  );
  expect(detail).toMatchObject({
    id: created.id,
    workspaceId,
    file: { header: { handle: "minou", name: "Minou" } },
  });
});

test("updates the agent file on disk", async () => {
  const created = createAgentResponseSchema.parse(
    await (await createAgent(minou)).json(),
  );
  const response = await updateAgent(created.id, {
    name: "Minou II",
    description: "Nouvelle description",
    appearance: spotted,
    provider: "openrouter",
    model: "autre-modele",
    body: "Nouveau corps.\n",
  });
  expect(response.status).toBe(200);
  const file = parseAgentFile(
    await readFile(agentFilePath(server.dataDir, workspaceId, "minou"), "utf8"),
  );
  expect(file).toEqual({
    header: {
      handle: "minou",
      provider: "openrouter",
      model: "autre-modele",
      name: "Minou II",
      description: "Nouvelle description",
      appearance: spotted,
    },
    body: "Nouveau corps.\n",
  });
});

test("answers 404 for an unknown agent", async () => {
  const response = await server.browser.get(`/api/agents/${newId()}`);
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "NOT_FOUND" });
});

test("keeps the winner's file when two requests race for a handle", async () => {
  const responses = await Promise.all([createAgent(minou), createAgent(minou)]);
  expect(responses.map((response) => response.status).sort()).toEqual([
    201, 409,
  ]);
  const path = agentFilePath(server.dataDir, workspaceId, "minou");
  expect(parseAgentFile(await readFile(path, "utf8")).header.name).toBe(
    "Minou",
  );
});
