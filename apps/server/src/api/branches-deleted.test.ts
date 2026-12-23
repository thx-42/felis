// What is left to the conversations that continue a deleted one (D-395).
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
import { noMentions } from "../chat/mentions.ts";
import { postMessage } from "../chat/post-message.ts";
import { provider, upload } from "../db/schema.ts";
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

const fork = async (id: string, bodyMd: string) => {
  const response = await server.browser.post(`/api/messages/${id}/fork`, {
    bodyMd,
  });
  const forked = threadSchema.parse(await response.json());
  await server.runs.idle();
  return forked.id;
};

const drop = async (threadId: string) => {
  const response = await server.browser.get(`/api/threads/${threadId}`, {
    method: "DELETE",
  });
  expect(response.status).toBe(204);
};

test("deleting a conversation leaves its start in those that continue it", async () => {
  const { mainThreadId, second } = await conversation();
  const middle = await fork(second.id, "Deux bis");
  const asked = (await state(middle)).messages.find(
    (entry) => entry.bodyMd === "Deux bis",
  );
  const last = await fork(asked?.id ?? "", "Trois");
  const other = await fork(asked?.id ?? "", "Deux");
  const { selfMemberId } = await state(middle);
  // Said before the origin, so both continue it; the reply follows its message.
  await drop(last);
  const write = (bodyMd: string, replyToId?: string) =>
    postMessage(server.db, {
      threadId: other,
      authorMemberId: selfMemberId,
      bodyMd,
      replyToId,
    });
  const said = write("Trois");
  write("Deux bis", said.id);
  const answer = write("Un");
  const left = await fork(answer.id, "Deux");
  const right = await fork(answer.id, "Trois");
  const before = [bodies(left), bodies(right)];
  expect(before[0]).toEqual(["Un", "Deux", "Trois", "Deux bis", "Deux"]);

  await drop(other);
  expect([bodies(left), bodies(right)]).toEqual(before);
  const kept = (await state(left)).messages;
  const reply = kept.find((entry) => entry.replyToId);
  expect(kept.find((entry) => entry.id === reply?.replyToId)?.bodyMd).toBe(
    "Trois",
  );
  // Again, one level further up: nothing is left of the first ones but this.
  await drop(middle);
  expect([bodies(left), bodies(right)]).toEqual(before);
  expect(bodies(mainThreadId)).toEqual(["Un", "Deux", "Trois"]);
});

test("a file sent in a private conversation goes with it, unless another shows it", async () => {
  const { threadId } = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const { selfMemberId } = await state(threadId);
  const write = (id: string, bodyMd: string, files: string[] = []) =>
    postMessage(server.db, {
      threadId: id,
      authorMemberId: selfMemberId,
      bodyMd,
      mentions: { ...noMentions, files },
    });
  const start = await fork(write(threadId, "Un").id, "Un");
  for (const id of ["shown", "alone"]) {
    server.db
      .insert(upload)
      .values({
        id,
        workspaceId,
        threadId: start,
        memberId: selfMemberId,
        name: `${id}.txt`,
        mediaType: "text/plain",
        size: 1,
        createdAt: new Date(),
      })
      .run();
  }
  write(start, "Deux", ["shown"]);
  const next = await fork(write(start, "Trois").id, "Trois");
  write(start, "Un", ["alone"]);
  await drop(start);
  const left = server.db.select().from(upload).all();
  expect(left.map((row) => [row.id, row.threadId])).toEqual([["shown", next]]);
  await drop(next);
  expect(server.db.select().from(upload).all()).toEqual([]);
});
