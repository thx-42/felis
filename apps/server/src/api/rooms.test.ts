import {
  agentAppearanceSchema,
  createAgentResponseSchema,
  createdRoomSchema,
  roomCategorySchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { message, provider, run, thread } from "../db/schema.ts";
import type { ModelFactory } from "../runs/model.ts";
import { scriptedModel, stallingModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;
let general: string;
let welcome: string;
let model: () => ReturnType<ModelFactory>;

beforeEach(async () => {
  model = () => scriptedModel(["Bonjour !"]);
  server = await createSignedInApp({ modelFactory: () => model() });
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
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-very-secret"),
    })
    .run();
  const created = await server.browser.post(
    `/api/workspaces/${workspaceId}/agents`,
    {
      handle: "minou",
      name: "Minou",
      description: "Assistant",
      appearance: agentAppearanceSchema.parse({ hue: 24, pattern: "solid" }),
      provider: "deepseek",
      model: "deepseek-chat",
      body: "Tu es Minou.",
    },
  );
  const agent = createAgentResponseSchema.parse(await created.json());
  general = agent.channelId ?? "";
  welcome = agent.threadId ?? "";
  await server.runs.idle();
});

afterEach(async () => {
  await server.cleanup();
});

async function sidebar() {
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/sidebar`,
  );
  return sidebarSchema.parse(await response.json());
}

function send(path: string, method: string, body?: unknown) {
  return server.browser.get(path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

async function category(name: string, roomIds: string[] = []) {
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/room-categories`,
    { name, roomIds },
  );
  return roomCategorySchema.parse(await response.json()).id;
}

async function room(name: string, categoryId: string | null = null) {
  const principal = (await sidebar()).members.find((m) => m.kind === "agent");
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/rooms`,
    { name, categoryId, principalAgentMemberId: principal?.id },
  );
  return createdRoomSchema.parse(await response.json());
}

const names = async () => (await sidebar()).rooms.map((entry) => entry.name);

test("a new category holds the rooms moved into it", async () => {
  const id = await category("Projets", [general]);
  const state = await sidebar();
  expect(state.categories).toEqual([{ id, name: "Projets" }]);
  expect(state.rooms[0]).toMatchObject({ id: general, categoryId: id });
});

test("an unknown room refuses the whole category", async () => {
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/room-categories`,
    { name: "Fantôme", roomIds: [general, newId()] },
  );
  expect(response.status).toBe(404);
  expect((await sidebar()).categories).toEqual([]);
});

test("rooms and categories are renamed without changing identity", async () => {
  const id = await category("Projets");
  await send(`/api/rooms/${general}`, "PATCH", { name: "accueil" });
  await send(`/api/room-categories/${id}`, "PATCH", { name: "Voyages" });
  const state = await sidebar();
  expect(state.categories).toEqual([{ id, name: "Voyages" }]);
  expect(state.rooms[0]).toMatchObject({ id: general, name: "accueil" });
});

test("a room is created with a thread, then moved and reordered", async () => {
  const first = await room("japon");
  const second = await room("budget");
  expect(await names()).toEqual(["général", "japon", "budget"]);
  expect((await sidebar()).rooms[1]?.mainThreadId).toBe(first.threadId);

  const move = { categoryId: null, beforeId: general };
  await send(`/api/rooms/${second.id}/move`, "POST", move);
  expect(await names()).toEqual(["budget", "général", "japon"]);

  const id = await category("Voyages");
  const into = { categoryId: id, beforeId: null };
  await send(`/api/rooms/${first.id}/move`, "POST", into);
  const moved = (await sidebar()).rooms.find((entry) => entry.id === first.id);
  expect(moved?.categoryId).toBe(id);
});

test("categories are reordered", async () => {
  const a = await category("A");
  const b = await category("B");
  await send(`/api/room-categories/${b}/move`, "POST", { beforeId: a });
  expect((await sidebar()).categories.map((c) => c.name)).toEqual(["B", "A"]);
});

test("deleting a category keeps its rooms, out of any category", async () => {
  const id = await category("Projets", [general]);
  await room("libre");
  const response = await send(`/api/room-categories/${id}`, "DELETE");
  expect(response.status).toBe(204);
  const state = await sidebar();
  expect(state.categories).toEqual([]);
  expect(state.rooms.map((r) => [r.name, r.categoryId])).toEqual([
    ["libre", null],
    ["général", null],
  ]);
});

test("deleting a room stops its reply and removes its conversation", async () => {
  model = () => stallingModel("Je commence");
  await server.browser.post(`/api/threads/${welcome}/messages`, {
    bodyMd: "Raconte.",
  });
  const response = await send(`/api/rooms/${general}`, "DELETE");
  expect(response.status).toBe(204);
  await server.runs.idle();
  expect((await sidebar()).rooms).toEqual([]);
  const where = eq(thread.id, welcome);
  expect(server.db.select().from(thread).where(where).all()).toEqual([]);
  expect(server.db.select().from(message).all()).toEqual([]);
  expect(server.db.select().from(run).all()).toEqual([]);
});

test("an unknown room cannot be changed", async () => {
  const response = await send(`/api/rooms/${newId()}`, "DELETE");
  expect(response.status).toBe(404);
});

test("a room with no answering agent stays quiet until one is named", async () => {
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/rooms`,
    { name: "calme", categoryId: null, principalAgentMemberId: null },
  );
  expect(response.status).toBe(201);
  const { threadId } = createdRoomSchema.parse(await response.json());
  const runs = () => server.db.select().from(run).all().length;
  const before = runs();

  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Il y a quelqu’un ?",
  });
  await server.runs.idle();
  expect(runs()).toBe(before);

  const minou = (await sidebar()).members.find((m) => m.kind === "agent");
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "@minou tu es là ?",
    mentions: { members: [minou?.id] },
  });
  await server.runs.idle();
  expect(runs()).toBe(before + 1);
});
