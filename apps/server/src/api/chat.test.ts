import {
  createAgentResponseSchema,
  dmResponseSchema,
  dmsSchema,
  handleAvailabilitySchema,
  messageSchema,
  messagesSchema,
  workspaceSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import {
  channel,
  event,
  member,
  provider,
  readMarker,
  thread,
} from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";

const appearance = { hue: 24, pattern: "stripes" } as const;
const minou = {
  handle: "minou",
  name: "Minou",
  description: "Assistant généraliste",
  appearance,
  provider: "openrouter",
  model: "deepseek-v4.1-flash",
  body: "Tu es Minou.\n",
};

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;
let agentId: string;
let roomId: string;
let userMemberId: string;
let agentMemberId: string;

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
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${workspaceId}/agents`, minou)
    ).json(),
  );
  if (!created.channelId) throw new Error("agent sans salon");
  agentId = created.id;
  roomId = created.channelId;

  const members = server.db
    .select()
    .from(member)
    .where(eq(member.workspaceId, workspaceId))
    .all();
  const human = members.find((entry) => entry.userId);
  const bot = members.find((entry) => entry.agentId);
  if (!human || !bot) throw new Error("membres absents");
  userMemberId = human.id;
  agentMemberId = bot.id;
});

afterEach(async () => {
  await server.cleanup();
});

/** The room's own conversation. */
function mainThread() {
  const row = server.db
    .select({ id: thread.id })
    .from(thread)
    .where(and(eq(thread.channelId, roomId), eq(thread.isMain, true)))
    .get();
  if (!row) throw new Error("conversation absente");
  return row;
}

function postThreadMessage(threadId: string, bodyMd: string) {
  return server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
}

function markRead(threadId: string, messageId: string) {
  return server.browser.post(`/api/threads/${threadId}/read`, { messageId });
}

async function dm() {
  const response = await server.browser.post(`/api/agents/${agentId}/dm`, {});
  expect(response.status).toBe(200);
  return dmResponseSchema.parse(await response.json());
}

async function dms() {
  return dmsSchema.parse(await (await server.browser.get("/api/dms")).json());
}

test("posts a message, lists it and records message.created", async () => {
  const created = mainThread();
  const response = await postThreadMessage(created.id, "Bonjour");
  expect(response.status).toBe(201);
  const posted = messageSchema.parse(await response.json());
  expect(posted).toMatchObject({
    authorMemberId: userMemberId,
    bodyMd: "Bonjour",
    runId: null,
  });

  // Sent while the greeting ran, it no longer waits once that run ended.
  await vi.waitFor(async () => {
    const listed = messagesSchema.parse(
      await (
        await server.browser.get(`/api/threads/${created.id}/messages`)
      ).json(),
    );
    expect(listed.messages).toEqual([{ ...posted, pending: undefined }]);
  }, 5_000);

  const events = server.db
    .select()
    .from(event)
    .where(
      and(
        eq(event.workspaceId, workspaceId),
        eq(event.type, "message.created"),
      ),
    )
    .all();
  expect(events).toHaveLength(1);
  expect(events[0]?.payloadJson).toEqual({
    messageId: posted.id,
    threadId: created.id,
  });
});

test("refuses a body made only of spaces", async () => {
  const created = mainThread();
  const response = await postThreadMessage(created.id, "   ");
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
});

test("opens the same direct message twice", async () => {
  const first = await dm();
  const second = await dm();
  expect(second).toEqual(first);

  const channels = server.db
    .select()
    .from(channel)
    .where(and(eq(channel.workspaceId, workspaceId), eq(channel.kind, "dm")))
    .all();
  expect(channels).toHaveLength(1);
  expect(channels[0]).toMatchObject({
    id: first.channelId,
    principalAgentMemberId: agentMemberId,
    dmMemberId: userMemberId,
  });
  const threads = server.db
    .select()
    .from(thread)
    .where(eq(thread.channelId, first.channelId))
    .all();
  expect(threads.map((entry) => entry.title)).toEqual(["Conversation"]);
  expect(threads[0]?.id).toBe(first.threadId);
});

test("counts the agent's messages as unread and never moves the marker back", async () => {
  const conversation = await dm();
  const first = postMessage(server.db, {
    threadId: conversation.threadId,
    authorMemberId: agentMemberId,
    bodyMd: "Bonjour",
  });
  const initial = await dms();
  expect(initial.dms).toHaveLength(1);
  expect(initial.dms[0]).toMatchObject({
    channelId: conversation.channelId,
    workspaceId,
    agentId,
    unread: 1,
    threads: [
      {
        id: conversation.threadId,
        title: "Conversation",
        main: true,
        unread: 1,
      },
    ],
  });

  expect((await markRead(conversation.threadId, first.id)).status).toBe(200);
  expect((await dms()).dms[0]?.unread).toBe(0);

  const second = postMessage(server.db, {
    threadId: conversation.threadId,
    authorMemberId: agentMemberId,
    bodyMd: "Encore",
  });
  expect((await dms()).dms[0]?.unread).toBe(1);

  await markRead(conversation.threadId, first.id);
  expect((await dms()).dms[0]?.unread).toBe(1);
  const marker = server.db
    .select()
    .from(readMarker)
    .where(eq(readMarker.threadId, conversation.threadId))
    .get();
  expect(marker?.lastReadMessageId).toBe(first.id);

  await markRead(conversation.threadId, second.id);
  expect((await dms()).dms[0]?.unread).toBe(0);
});

test("answers 404 for an unknown thread", async () => {
  const response = await server.browser.get(`/api/threads/${newId()}/messages`);
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "NOT_FOUND" });
});

test("tells taken handles from free ones", async () => {
  const check = async (name: string) =>
    handleAvailabilitySchema.parse(
      await (await server.browser.get(`/api/handles/${name}`)).json(),
    ).available;
  expect(await check("teo")).toBe(false);
  expect(await check("minou")).toBe(false);
  expect(await check("libre")).toBe(true);
});
