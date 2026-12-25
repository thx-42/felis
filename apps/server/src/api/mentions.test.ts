// Naming agents in a message wakes them, one after the other (D-048).
import {
  aiSettingsSchema,
  createAgentResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { agent, member, provider } from "../db/schema.ts";
import { scriptedModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setUp() {
  server = await createSignedInApp({
    modelFactory: ({ modelId }) => scriptedModel([`Ici ${modelId}.`]),
  });
  return agentsIn();
}

/** Moka and pixel, in moka's first thread. */
async function agentsIn() {
  const ws = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId: ws,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(ws, "key", "sk-secret"),
    })
    .run();
  const threads: string[] = [];
  for (const handle of ["moka", "pixel"]) {
    const created = createAgentResponseSchema.parse(
      await (
        await server.browser.post(`/api/workspaces/${ws}/agents`, {
          handle,
          name: handle,
          description: "",
          appearance: { hue: 240, pattern: "solid" },
          provider: "deepseek",
          model: handle,
          body: `Tu es ${handle}.`,
        })
      ).json(),
    );
    threads.push(created.threadId ?? "");
  }
  await server.runs.idle();
  const memberOf = (handle: string) =>
    server.db
      .select({ id: member.id })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(eq(agent.handle, handle))
      .get()?.id ?? "";
  return { ws, threadId: threads[0] ?? "", memberOf };
}

async function say(threadId: string, body: unknown) {
  const response = await server.browser.post(
    `/api/threads/${threadId}/messages`,
    body,
  );
  await server.runs.idle();
  return response;
}

async function lastBodies(threadId: string, n: number) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  const { messages } = threadStateSchema.parse(await response.json());
  return messages.slice(-n).map((m) => m.bodyMd);
}

test("@pixel answers in moka’s thread, instead of moka", async () => {
  const { threadId, memberOf } = await setUp();
  await say(threadId, {
    bodyMd: "@pixel tu en penses quoi ?",
    mentions: { members: [memberOf("pixel")] },
  });
  expect(await lastBodies(threadId, 2)).toEqual([
    "@pixel tu en penses quoi ?",
    "Ici pixel.",
  ]);
});

test("two named agents answer one after the other, in order", async () => {
  const { threadId, memberOf } = await setUp();
  await say(threadId, {
    bodyMd: "@pixel et @moka ?",
    mentions: { members: [memberOf("pixel"), memberOf("moka")] },
  });
  expect(await lastBodies(threadId, 3)).toEqual([
    "@pixel et @moka ?",
    "Ici pixel.",
    "Ici moka.",
  ]);
});

test("a member from elsewhere is refused", async () => {
  const { threadId } = await setUp();
  const response = await say(threadId, {
    bodyMd: "@personne",
    mentions: { members: ["inconnu"] },
  });
  expect(response.status).toBe(422);
});

test("an agent naming @pixel in its answer makes pixel answer after it", async () => {
  server = await createSignedInApp({
    modelFactory: ({ modelId }) =>
      scriptedModel([
        modelId === "moka" ? "Je demande à @pixel." : "Ici pixel.",
      ]),
  });
  const { threadId } = await agentsIn();
  await say(threadId, { bodyMd: "Une idée ?" });
  expect(await lastBodies(threadId, 3)).toEqual([
    "Une idée ?",
    "Je demande à @pixel.",
    "Ici pixel.",
  ]);
});

test("agents naming each other stop after a few turns without a human", async () => {
  server = await createSignedInApp({
    modelFactory: ({ modelId }) =>
      scriptedModel([modelId === "moka" ? "À toi @pixel." : "À toi @moka."]),
  });
  const { threadId } = await agentsIn();
  await say(threadId, { bodyMd: "Discutez." });
  const { messages } = threadStateSchema.parse(
    await (
      await server.browser.get(`/api/threads/${threadId}/messages`)
    ).json(),
  );
  const afterHuman =
    messages.length -
    1 -
    messages.findLastIndex((m) => m.bodyMd === "Discutez.");
  expect(afterHuman).toBe(aiSettingsSchema.parse({}).agentTurns);
});
