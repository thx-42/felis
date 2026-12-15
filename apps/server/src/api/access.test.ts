import {
  createAgentResponseSchema,
  createdRoomSchema,
  sidebarSchema,
  threadSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { allowedIn } from "../chat/access.ts";
import { sweepTemporary } from "../chat/temporary.ts";
import {
  channelMember,
  event,
  member,
  message,
  provider,
  thread,
} from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";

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
      id: "p1",
      workspaceId,
      preset: "openrouter",
      name: "openrouter",
      baseUrl: "http://127.0.0.1:1",
      apiKeyRef: "{{vault:openrouter}}",
    })
    .run();
  for (const handle of ["minou", "felix"]) {
    const agent = await server.browser.post(
      `/api/workspaces/${workspaceId}/agents`,
      {
        handle,
        name: handle,
        description: "Aide",
        appearance: { hue: 24, pattern: "stripes" },
        provider: "openrouter",
        model: "m",
        body: "Aide.",
      },
    );
    createAgentResponseSchema.parse(await agent.json());
  }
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

async function privateRoom() {
  const { members } = await sidebar();
  const [minou, felix] = members.filter((m) => m.kind === "agent");
  const me = members.find((m) => m.kind === "human");
  if (!minou || !felix || !me) throw new Error("membres absents");
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/rooms`,
    {
      name: "secret",
      categoryId: null,
      principalAgentMemberId: minou.id,
      memberIds: [minou.id],
    },
  );
  const room = createdRoomSchema.parse(await response.json());
  return { ...room, minou: minou.id, felix: felix.id, me: me.id };
}

const say = (threadId: string, bodyMd: string, members: string[] = []) =>
  server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd,
    mentions: { members, files: [], artifacts: [], skills: [] },
  });

test("a private room holds only who was chosen, and its author", async () => {
  const room = await privateRoom();
  const listed = (await sidebar()).rooms.find((r) => r.id === room.id);
  expect(listed?.memberIds?.sort()).toEqual([room.minou, room.me].sort());
  expect(allowedIn(server.db, room.threadId, [room.felix])).toEqual([]);
  const refused = await say(room.threadId, "Salut @felix", [room.felix]);
  expect(refused.status).toBe(422);
});

test("without access, a room and its conversation do not exist", async () => {
  const room = await privateRoom();
  server.db
    .delete(channelMember)
    .where(eq(channelMember.memberId, room.me))
    .run();
  // The workspace's owner would still see it (D-230).
  expect((await sidebar()).rooms.map((r) => r.id)).toContain(room.id);
  server.db
    .update(member)
    .set({ role: "member" })
    .where(eq(member.id, room.me))
    .run();
  expect((await sidebar()).rooms.map((r) => r.id)).not.toContain(room.id);
  for (const path of ["messages", "stats"]) {
    const response = await server.browser.get(
      `/api/threads/${room.threadId}/${path}`,
    );
    expect(response.status).toBe(404);
  }
  expect((await say(room.threadId, "Coucou")).status).toBe(404);
});

test("a temporary thread is erased with its messages and events", async () => {
  const { threadId, minou } = await privateRoom();
  const open = async () =>
    threadSchema.parse(
      await (
        await server.browser.post(`/api/threads/${threadId}/temporary`, {})
      ).json(),
    );
  const left = await open();
  expect((await say(left.id, "Secret", [minou])).status).toBe(201);
  await server.runs.idle();

  const traces = (id: string) => [
    ...server.db.select().from(message).where(eq(message.threadId, id)).all(),
    ...server.db
      .select()
      .from(event)
      .all()
      .filter((row) => row.payloadJson.threadId === id),
  ];
  expect(traces(left.id).length).toBeGreaterThan(0);
  const removed = await server.browser.get(`/api/threads/${left.id}`, {
    method: "DELETE",
  });
  expect(removed.status).toBe(204);
  expect(traces(left.id)).toEqual([]);

  // One nobody reads any more goes by itself; a fresh one stays.
  const abandoned = await open();
  expect(await sweepTemporary(server.db, server.runs, new Date(0))).toBe(0);
  expect(await sweepTemporary(server.db, server.runs)).toBe(1);
  expect(
    server.db.select().from(thread).where(eq(thread.id, abandoned.id)).all(),
  ).toEqual([]);
});

test("a temporary thread read again while the sweep waits is kept", async () => {
  const { threadId } = await privateRoom();
  const open = async () =>
    threadSchema.parse(
      await (
        await server.browser.post(`/api/threads/${threadId}/temporary`, {})
      ).json(),
    );
  const ids = [(await open()).id, (await open()).id];
  server.db
    .update(thread)
    .set({ seenAt: new Date(0) })
    .run();
  // While the sweep stops the first thread's runs, its reader comes back to
  // both, as keepAlive does.
  const runs = {
    ...server.runs,
    dataDir: server.runs.dataDir,
    stopThread: async () => {
      server.db.update(thread).set({ seenAt: new Date() }).run();
    },
  };
  expect(await sweepTemporary(server.db, runs, new Date(1_000))).toBe(0);
  const kept = server.db.select({ id: thread.id }).from(thread).all();
  expect(kept.map((row) => row.id)).toEqual(expect.arrayContaining(ids));
});
