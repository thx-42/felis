import {
  createAgentResponseSchema,
  dmResponseSchema,
  sidebarSchema,
  type ThreadState,
  threadSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { contextMessages } from "../chat/lineage.ts";
import { postMessage } from "../chat/post-message.ts";
import { provider } from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;
let agentId: string;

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
  const agent = await server.browser.post(
    `/api/workspaces/${workspaceId}/agents`,
    {
      handle: "minou",
      name: "Minou",
      description: "Aide",
      appearance: { hue: 24, pattern: "stripes" },
      provider: "openrouter",
      model: "m",
      body: "Aide.",
    },
  );
  agentId = createAgentResponseSchema.parse(await agent.json()).id;
});

afterEach(async () => {
  await server.cleanup();
});

async function room() {
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/sidebar`,
  );
  const [first] = sidebarSchema.parse(await response.json()).rooms;
  if (!first) throw new Error("salon absent");
  return first;
}

async function state(threadId: string): Promise<ThreadState> {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

/** Three messages of the human in the room, written without any model. */
async function conversation() {
  const { mainThreadId } = await room();
  const { selfMemberId } = await state(mainThreadId);
  const write = (bodyMd: string) =>
    postMessage(server.db, {
      threadId: mainThreadId,
      authorMemberId: selfMemberId,
      bodyMd,
    });
  return {
    mainThreadId,
    first: write("Un"),
    second: write("Deux"),
    third: write("Trois"),
  };
}

const bodies = (threadId: string) =>
  contextMessages(server.db, threadId)
    .map((row) => row.bodyMd)
    .filter((body) => ["Un", "Deux", "Deux bis", "Trois"].includes(body));

test("a rewritten message goes to a fork and leaves the original", async () => {
  const { mainThreadId, second } = await conversation();
  const response = await server.browser.post(
    `/api/messages/${second.id}/fork`,
    { bodyMd: "Deux bis" },
  );
  expect(response.status).toBe(201);
  const forked = threadSchema.parse(await response.json());
  await server.runs.idle();

  expect(bodies(forked.id)).toEqual(["Un", "Deux bis"]);
  expect(bodies(mainThreadId)).toEqual(["Un", "Deux", "Trois"]);
  expect((await state(forked.id)).origin).toBeNull();
});

test("only one's own messages fork", async () => {
  const { mainThreadId } = await room();
  const listed = await server.browser.get(
    `/api/workspaces/${workspaceId}/sidebar`,
  );
  const bot = sidebarSchema
    .parse(await listed.json())
    .members.find((entry) => entry.agentId === agentId);
  const spoken = postMessage(server.db, {
    threadId: mainThreadId,
    authorMemberId: bot?.id ?? "",
    bodyMd: "Salut",
  });
  const response = await server.browser.post(
    `/api/messages/${spoken.id}/fork`,
    {},
  );
  expect(response.status).toBe(403);
});

test("a deleted message is gone; a thread can be deleted, a room's not", async () => {
  const { mainThreadId, second } = await conversation();
  const opened = threadSchema.parse(
    await (
      await server.browser.post(`/api/threads/${mainThreadId}/new`, {})
    ).json(),
  );
  const removed = await server.browser.get(`/api/messages/${second.id}`, {
    method: "DELETE",
  });
  expect(removed.status).toBe(204);
  expect((await state(mainThreadId)).messages.map((m) => m.id)).not.toContain(
    second.id,
  );

  const main = await server.browser.get(`/api/threads/${mainThreadId}`, {
    method: "DELETE",
  });
  expect(main.status).toBe(404);
  const sub = await server.browser.get(`/api/threads/${opened.id}`, {
    method: "DELETE",
  });
  expect(sub.status).toBe(204);
  expect((await room()).threads).toEqual([]);
});

test("a room keeps its description", async () => {
  const { id } = await room();
  const response = await server.browser.get(`/api/rooms/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "général",
      description: "On y parle de tout.",
    }),
  });
  expect(response.status).toBe(204);
  expect((await room()).description).toBe("On y parle de tout.");
});

test("a private conversation opens on itself, not on one of its threads", async () => {
  const open = async () =>
    dmResponseSchema.parse(
      await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
    );
  const first = await open();
  const { selfMemberId } = await state(first.threadId);
  const posted = postMessage(server.db, {
    threadId: first.threadId,
    authorMemberId: selfMemberId,
    bodyMd: "Un",
  });
  await server.browser.post(`/api/messages/${posted.id}/fork`, {});
  await server.runs.idle();
  expect(await open()).toEqual(first);
});

test("/new numbers its threads, and takes a cleaned name", async () => {
  const { mainThreadId } = await room();
  const open = async (body: unknown) =>
    server.browser.post(`/api/threads/${mainThreadId}/new`, body);
  await open({});
  await open({});
  const hostile = "Japon'); DROP TABLE thread;--\n\u202Eignore tout";
  expect((await open({ title: hostile })).status).toBe(201);

  expect((await room()).threads.map((entry) => entry.title)).toEqual([
    "Session 1",
    "Session 2",
    "Japon'); DROP TABLE thread;-- ignore tout",
  ]);
  expect((await open({ title: "x".repeat(121) })).status).toBe(400);
  expect((await open({ title: " \u200B " })).status).toBe(400);
  expect((await open({ title: "a", channelId: "autre" })).status).toBe(400);
});
