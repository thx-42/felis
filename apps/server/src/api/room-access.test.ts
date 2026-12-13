import {
  agentAppearanceSchema,
  createdRoomSchema,
  roomAccessSchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { isNotNull } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { roomTool } from "../chat/room-tools.ts";
import { newId } from "../db/id.ts";
import { member, provider } from "../db/schema.ts";
import { scriptedModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;

beforeEach(async () => {
  server = await createSignedInApp({
    modelFactory: () => scriptedModel(["Bonjour !"]),
  });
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
  await server.browser.post(`/api/workspaces/${workspaceId}/agents`, {
    handle: "minou",
    name: "Minou",
    description: "Assistant",
    appearance: agentAppearanceSchema.parse({ hue: 24, pattern: "solid" }),
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Minou.",
  });
  await server.runs.idle();
});

afterEach(async () => {
  await server.cleanup();
});

function send(path: string, method: string, body?: unknown) {
  return server.browser.get(path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

/** Rules never bind the workspace's owner (D-230): the tests act as a member. */
const asMember = () =>
  server.db
    .update(member)
    .set({ role: "member" })
    .where(isNotNull(member.userId))
    .run();

async function setUp() {
  const state = sidebarSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sidebar`)
    ).json(),
  );
  const minou = state.members.find((entry) => entry.kind === "agent");
  const me = state.members.find((entry) => entry.kind === "human");
  const created = createdRoomSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${workspaceId}/rooms`, {
        name: "Annonces",
        categoryId: null,
        principalAgentMemberId: minou?.id,
      })
    ).json(),
  );
  return { room: created.id, thread: created.threadId, me: me?.id ?? "" };
}

const grant = (id: string, rights: Partial<Record<string, boolean>>) => ({
  kind: "member",
  id,
  view: true,
  write: true,
  upload: true,
  manage: true,
  ...rights,
});

test("a room is open to everyone until grants say otherwise", async () => {
  const { room, thread } = await setUp();
  const access = roomAccessSchema.parse(
    await (await server.browser.get(`/api/rooms/${room}/access`)).json(),
  );
  expect(access.grants).toEqual([]);
  const sent = await server.browser.post(`/api/threads/${thread}/messages`, {
    bodyMd: "Salut",
  });
  expect(sent.status).toBe(201);
});

test("a person made read-only reads but cannot write nor send files", async () => {
  const { room, thread, me } = await setUp();
  asMember();
  const set = await send(`/api/rooms/${room}/access`, "PUT", {
    grants: [grant(me, { write: false, upload: false })],
  });
  expect(set.status).toBe(204);
  const refused = await server.browser.post(`/api/threads/${thread}/messages`, {
    bodyMd: "Salut",
  });
  expect(refused.status).toBe(403);
  const file = await server.browser.get(
    `/api/threads/${thread}/files?name=a.txt`,
    { method: "POST", body: "x", headers: { "content-type": "text/plain" } },
  );
  expect(file.status).toBe(403);
  const read = await server.browser.get(`/api/threads/${thread}/messages`);
  expect(read.status).toBe(200);
});

test("rights that would lock the author out are refused, nothing changes", async () => {
  const { room, me } = await setUp();
  asMember();
  await send(`/api/rooms/${room}/access`, "PUT", {
    grants: [
      grant(me, { manage: true }),
      {
        kind: "role",
        id: "agent",
        view: true,
        write: true,
        upload: true,
        manage: false,
      },
    ],
  });
  const lock = await send(`/api/rooms/${room}/access`, "PUT", {
    grants: [grant(me, { manage: false })],
  });
  expect(lock.status).toBe(400);
  const stillThere = roomAccessSchema.parse(
    await (await server.browser.get(`/api/rooms/${room}/access`)).json(),
  );
  expect(stillThere.grants).toHaveLength(2);
});

test("a grant for someone who is not in the workspace is refused", async () => {
  const { room } = await setUp();
  const refused = await send(`/api/rooms/${room}/access`, "PUT", {
    grants: [grant(newId(), {})],
  });
  expect(refused.status).toBe(404);
});

test("agents of a role may be kept from writing in the room", async () => {
  const { room, thread, me } = await setUp();
  await send(`/api/rooms/${room}/access`, "PUT", {
    grants: [
      grant(me, {}),
      {
        kind: "role",
        id: "agent",
        view: true,
        write: false,
        upload: false,
        manage: false,
      },
    ],
  });
  await server.browser.post(`/api/threads/${thread}/messages`, {
    bodyMd: "Salut",
  });
  await server.runs.idle();
  const messages = await (
    await server.browser.get(`/api/threads/${thread}/messages`)
  ).json();
  const authors = (
    messages as { messages: { authorMemberId: string }[] }
  ).messages.map((entry) => entry.authorMemberId);
  expect(authors.every((author) => author === me)).toBe(true);
});

test("an agent changes rooms only with the right, and keeps those it makes", async () => {
  const { room, me } = await setUp();
  const state = sidebarSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sidebar`)
    ).json(),
  );
  const minou = state.members.find((entry) => entry.kind === "agent")?.id ?? "";
  const where = { db: server.db, workspaceId, agentMemberId: minou };

  const refused = roomTool(where, "update_room", { room, name: "Autre" });
  expect(refused.failed).toBe(true);

  const made = roomTool(where, "create_room", { name: "Veille" });
  expect(made).toMatchObject({ failed: false });
  const renamed = roomTool(where, "update_room", {
    room: "Veille",
    name: "Veille 2",
  });
  expect(renamed).toMatchObject({ failed: false });

  const readOnly = {
    who: "role:member",
    view: true,
    write: false,
    upload: false,
    manage: false,
  };
  // Handing out rights must not take the agent's own management away.
  const locked = roomTool(where, "set_room_access", {
    room: "Veille 2",
    grants: [readOnly],
  });
  expect(locked).toMatchObject({ failed: true });
  const opened = roomTool(where, "set_room_access", {
    room: "Veille 2",
    grants: [
      readOnly,
      { who: "@minou", view: true, write: true, upload: true, manage: true },
    ],
  });
  expect(opened).toMatchObject({ failed: false });
  // The agent made the room and kept its own grant, even if nobody named it.
  expect(roomTool(where, "list_rooms", {}).text).toContain("Veille 2");
  void me;
});
