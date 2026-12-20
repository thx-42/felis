import {
  createAgentResponseSchema,
  sessionSummarySchema,
  sessionsSchema,
  threadSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { readSeatFile } from "../agents/seat.ts";
import { nameSession } from "../chat/auto-title.ts";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import { cliSession, provider, run } from "../db/schema.ts";
import { pricingFrom } from "../providers/pricing.ts";
import { cliPrompt } from "../runs/cli-prompt.ts";
import type { ModelFactory } from "../runs/model.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

afterEach(() => server.cleanup());

async function setUp(
  read: object = { title: "Voyage au Japon", summary: "Départ le 12 avril." },
  context = 128_000,
) {
  // The summary is read without a stream: the model's second argument.
  const script = sequenceModel(
    [{ text: "Salut." }, { text: "Vol du 12 avril retenu." }],
    read,
  );
  const modelFactory = () => script.model;
  server = await createSignedInApp({
    modelFactory,
    pricing: pricingFrom({
      deepseek: { models: { "deepseek-chat": { limit: { context } } } },
    }),
  });
  const workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-secret"),
    })
    .run();
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${workspaceId}/agents`, {
        handle: "moka",
        name: "Moka",
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Moka.",
      })
    ).json(),
  );
  await server.runs.idle();
  const list = async (query = "") =>
    sessionsSchema.parse(
      await (
        await server.browser.get(
          `/api/workspaces/${workspaceId}/sessions${query}`,
        )
      ).json(),
    ).sessions;
  return { threadId: created.threadId ?? "", list, modelFactory, script };
}

test("a session takes its name from its first words and is found again", async () => {
  const read = { title: "Voyage au Japon", summary: "Départ le 12 avril." };
  const { threadId, list } = await setUp(read);
  const opened = threadSchema.parse(
    await (
      await server.browser.post(`/api/threads/${threadId}/new`, {})
    ).json(),
  );
  await server.browser.post(`/api/threads/${opened.id}/messages`, {
    bodyMd: "Cherche un vol pour Kyoto",
  });
  await server.runs.idle();

  expect(await list("?q=kyoto")).toMatchObject([
    { threadId: opened.id, title: "Cherche un vol pour Kyoto", kind: "room" },
  ]);
  expect(await list("?q=introuvable")).toEqual([]);

  const path = `/api/threads/${opened.id}`;
  const state = async () =>
    threadStateSchema.parse(
      await (await server.browser.get(`${path}/messages`)).json(),
    );
  const summarize = () => server.browser.post(`${path}/summary`, {});
  const authorMemberId = (await state()).selfMemberId;
  const add = (bodyMd: string, hidden = false) =>
    postMessage(server.db, {
      threadId: opened.id,
      authorMemberId,
      bodyMd,
      hidden,
    });
  add("invisible".repeat(1000), true);
  add("   ");
  for (let i = 0; i < 50; i++) add("Suite");
  expect((await summarize()).status).toBe(409);
  const last = add("Fin".repeat(2700));
  const response = await summarize();
  expect(await state()).toMatchObject({
    summarizedAt: expect.any(String),
    summarizedThrough: last.id,
  });
  expect((await summarize()).status).toBe(409);
  expect(sessionSummarySchema.parse(await response.json()).title).toBe(
    "Voyage au Japon",
  );
  add("a".repeat(7999));
  expect((await summarize()).status).toBe(409);
  add("b");
  read.summary = "Hôtel réservé.";
  expect((await summarize()).status).toBe(200);
  expect(await list("?q=12 avril")).toMatchObject([
    {
      title: "Voyage au Japon",
      summary: "Départ le 12 avril.\n\nHôtel réservé.",
    },
  ]);
});

test("compaction replaces history in model calls but keeps it in the conversation", async () => {
  const read = { title: "Voyage", summary: "Départ le 12 avril." };
  const { threadId, script } = await setUp(read);
  const path = `/api/threads/${threadId}`;
  const state = async () =>
    threadStateSchema.parse(
      await (await server.browser.get(`${path}/messages`)).json(),
    );
  const authorMemberId = (await state()).selfMemberId;
  const add = (bodyMd: string) =>
    postMessage(server.db, { threadId, authorMemberId, bodyMd });
  const compact = () => server.browser.post(`${path}/summary`, {});
  add("old-first-unique");
  for (let i = 0; i < 5; i++) add("x".repeat(9000));
  add("old-last-unique");
  const before = (await state()).messages;
  const calls = script.guardPrompts.length;
  expect((await compact()).status).toBe(200);
  const chunks = script.guardPrompts.slice(calls);
  expect(chunks[0]).toContain("old-first-unique");
  expect(chunks.at(-1)).toContain("old-last-unique");
  expect(chunks.at(-1)).not.toContain("Départ le 12 avril.");
  expect((await state()).messages).toEqual(before);
  await server.browser.post(`${path}/messages`, { bodyMd: "next-turn-unique" });
  await server.runs.idle();
  const prompt = script.prompts.at(-1);
  expect(prompt).toContain("Départ le 12 avril.");
  expect(prompt).toContain("next-turn-unique");
  expect(prompt).not.toContain("old-first-unique");
  expect(prompt).not.toContain("old-last-unique");
  for (let i = 0; i < 50; i++) add("OK");
  expect((await compact()).status).toBe(409);
  add("second-batch".repeat(700));
  read.summary = "Retour le 25 avril.";
  const next = await compact();
  expect(sessionSummarySchema.parse(await next.json()).summary).toBe(
    "Départ le 12 avril.\n\nDépart le 12 avril.\n\nRetour le 25 avril.",
  );
  expect(script.guardPrompts.at(-1)).toContain("second-batch");
  expect(script.guardPrompts.at(-1)).not.toContain("old-last-unique");
  await server.browser.post(`${path}/messages`, { bodyMd: "Suite ?" });
  await server.runs.idle();
  expect(script.prompts.at(-1)).toContain("Départ le 12 avril.");
  expect(script.prompts.at(-1)).toContain("Retour le 25 avril.");
});

test("the CLI starts fresh from the summary without replaying the old session", async () => {
  const { threadId } = await setUp();
  const first = server.db.select().from(run).get();
  if (!first) throw new Error("Missing opening run");
  const { agentMemberId, providerId } = first;
  server.db
    .insert(cliSession)
    .values({
      threadId,
      agentMemberId,
      providerId,
      sessionId: "old",
      toolsKey: "tools",
    })
    .run();
  const path = `/api/threads/${threadId}`;
  const { selfMemberId } = threadStateSchema.parse(
    await (await server.browser.get(`${path}/messages`)).json(),
  );
  const say = (bodyMd: string) =>
    postMessage(server.db, { threadId, authorMemberId: selfMemberId, bodyMd });
  say("old-cli-history".repeat(600));
  expect((await server.browser.post(`${path}/summary`, {})).status).toBe(200);
  expect(server.db.select().from(cliSession).all()).toEqual([]);
  const next = say("next-cli-turn");
  const input = {
    threadId,
    agentMemberId,
    runId: newId(),
    file: await readSeatFile(server.db, agentMemberId),
  };
  const prompt = cliPrompt(server.db, { ...input, seen: null });
  expect(prompt.text).toContain("Départ le 12 avril.");
  expect(prompt.text).toContain("next-cli-turn");
  expect(prompt.text).not.toContain("old-cli-history");
  say("another-turn");
  expect(cliPrompt(server.db, { ...input, seen: next.id }).text).not.toContain(
    "Départ le 12 avril.",
  );
});

test("a session is named by its agent after the first exchange, once", async () => {
  const read = { sessionTitle: "Vols pour Kyoto" };
  const { threadId, list, modelFactory } = await setUp(read);
  const opened = threadSchema.parse(
    await (
      await server.browser.post(`/api/threads/${threadId}/new`, {})
    ).json(),
  );
  await server.browser.post(`/api/threads/${opened.id}/messages`, {
    bodyMd: "Cherche un vol pour Kyoto",
  });
  await server.runs.idle();
  // OpenCode Go refuses a request without a session id.
  server.db.update(provider).set({ preset: "opencode-go" }).run();
  const sent: Array<Record<string, string> | undefined> = [];
  const deps = {
    db: server.db,
    vault: server.vault,
    modelFactory: (input: Parameters<ModelFactory>[0]) => {
      sent.push(input.headers);
      return modelFactory();
    },
    dataDir: server.dataDir,
  };
  await nameSession(deps, opened.id);
  expect(await nameSession(deps, opened.id)).toBeUndefined();
  expect(await list("?q=kyoto")).toMatchObject([{ title: "Vols pour Kyoto" }]);
  expect(sent).toEqual([{ "x-opencode-session": expect.any(String) }]);
});

test.each([
  [100_000, 45_000, false],
  [100_000, 45_000, true],
  [1_000_000, 400_000, false],
])(
  "compacts only prior messages at the threshold for a %i token window (threshold %i, failure %s)",
  async (context, threshold, failure) => {
    const read = failure ? { title: "", summary: "" } : undefined;
    const { threadId, script } = await setUp(read, context);
    const path = `/api/threads/${threadId}/messages`;
    async function send(contextTokens: number, bodyMd: string) {
      server.db
        .update(run)
        .set({ usageJson: { inputTokens: 900_000, contextTokens } })
        .run();
      await server.browser.post(path, { bodyMd });
      await server.runs.idle();
    }
    await send(0, "old-history".repeat(800));
    await send(threshold - 1, "still below");
    expect(script.guardPrompts).toHaveLength(0);
    expect(script.prompts.at(-1)).toContain("old-history");
    await send(threshold, "new request");
    expect(script.guardPrompts).toHaveLength(1);
    expect(script.guardPrompts[0]).toContain("still below");
    expect(script.guardPrompts[0]).not.toContain("new request");
    expect(script.prompts.at(-1)).toContain("new request");
    if (failure) {
      expect(script.prompts.at(-1)).toContain("old-history");
      return;
    }
    expect(script.prompts.at(-1)).toContain("Départ le 12 avril.");
    expect(script.prompts.at(-1)).not.toContain("old-history");
    await send(threshold, "short follow-up");
    expect(script.guardPrompts).toHaveLength(1);
  },
);
