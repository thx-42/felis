import {
  createAgentResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { provider, run } from "../db/schema.ts";
import { appendEvent, readEvents } from "../runs/journal.ts";
import type { ModelFactory } from "../runs/model.ts";
import { failingModel, scriptedModel, stallingModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;

afterEach(async () => {
  await server.cleanup();
});

/** A workspace with its first agent, whose greeting has already ended. */
async function setUp(model: () => ReturnType<ModelFactory>) {
  let current = () => scriptedModel(["Salut, ", "je suis Minou."]);
  server = await createSignedInApp({ modelFactory: () => current() });
  const workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const apiKeyRef = server.vault.set(workspaceId, "key", "sk-very-secret");
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef,
    })
    .run();
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/agents`,
    {
      handle: "minou",
      name: "Minou",
      description: "Assistant",
      appearance: { hue: 24, pattern: "solid" },
      provider: "deepseek",
      model: "deepseek-chat",
      body: "Tu es Minou.",
    },
  );
  const { threadId = "" } = createAgentResponseSchema.parse(
    await response.json(),
  );
  await server.runs.idle();
  current = model as typeof current;
  return { workspaceId, threadId };
}

async function state(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

function say(threadId: string, bodyMd: string) {
  return server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
}

/** Waits until the journal holds a text event for a running answer. */
async function partialAnswer(threadId: string) {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const found = (await state(threadId)).runs.find(
      (entry) => entry.status === "running" && entry.text,
    );
    if (found) return found;
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for a partial running answer");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test("greets in #général, then answers with the whole thread", async () => {
  const model = scriptedModel(["Il fait ", "beau."]);
  const { workspaceId, threadId } = await setUp(() => model);
  await say(threadId, "Quel temps ?");
  await server.runs.idle();

  const { messages, runs } = await state(threadId);
  expect(messages.map((entry) => entry.bodyMd)).toEqual([
    "Salut, je suis Minou.",
    "Quel temps ?",
    "Il fait beau.",
  ]);
  expect(runs.at(-1)).toMatchObject({
    status: "done",
    model: "deepseek-chat",
    usage: { inputTokens: 12, outputTokens: 3 },
  });
  const sent = JSON.stringify(model.doStreamCalls[0]?.prompt);
  expect(sent).toContain("Tu es Minou.");
  expect(sent).toContain("@teo : Quel temps ?");
  expect(sent).not.toContain("sk-very-secret");

  const types = readEvents(server.db, workspaceId, 0).map((e) => e.type);
  expect(types.slice(-3)).toEqual([
    "run.text",
    "message.created",
    "run.finished",
  ]);
});

test("keeps the partial text of a cancelled answer", async () => {
  const { threadId } = await setUp(() => stallingModel("Je commence"));
  await say(threadId, "Raconte");
  const running = await partialAnswer(threadId);
  const response = await server.browser.post(
    `/api/runs/${running.id}/cancel`,
    {},
  );
  expect(response.status).toBe(200);

  const { messages, runs } = await state(threadId);
  expect(runs.at(-1)?.status).toBe("cancelled");
  expect(messages.at(-1)?.bodyMd).toBe("Je commence");
});

test("records a failure without leaking the key, then retries", async () => {
  let attempts = 0;
  const { threadId } = await setUp(() => {
    attempts += 1;
    return attempts === 1
      ? failingModel("bad key sk-very-secret")
      : scriptedModel(["Me revoilà."]);
  });
  await say(threadId, "Allô ?");
  await server.runs.idle();
  const failed = (await state(threadId)).runs.at(-1);
  expect(failed?.status).toBe("error");
  expect(failed?.error).toContain("bad key");
  expect(failed?.error).not.toContain("sk-very-secret");

  const retried = await server.browser.post(
    `/api/runs/${failed?.id}/retry`,
    {},
  );
  expect(retried.status).toBe(201);
  await server.runs.idle();
  expect((await state(threadId)).messages.at(-1)?.bodyMd).toBe("Me revoilà.");
});

test("keeps the usage accumulated before a run is stopped", async () => {
  let calls = 0;
  const usage = {
    inputTokens: {
      total: 12,
      noCache: 12,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 3, text: 3, reasoning: undefined },
  };
  const model = new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => {
      calls += 1;
      if (calls === 1) {
        return {
          stream: simulateReadableStream({
            chunks: [
              {
                type: "tool-call" as const,
                toolCallId: "call-1",
                toolName: "list_workflows",
                input: "{}",
              },
              {
                type: "finish" as const,
                finishReason: {
                  unified: "tool-calls" as const,
                  raw: "tool_calls",
                },
                usage,
              },
            ],
          }),
        };
      }
      return {
        stream: new ReadableStream({
          start(controller) {
            abortSignal?.addEventListener("abort", () =>
              controller.error(abortSignal.reason),
            );
          },
        }),
      };
    },
  });
  const { threadId } = await setUp(() => model);
  await say(threadId, "Compte.");
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if ((await state(threadId)).toolCalls.length > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const running = (await state(threadId)).runs.at(-1);
  await server.browser.post(`/api/runs/${running?.id}/cancel`, {});
  await server.runs.idle();
  expect((await state(threadId)).runs.at(-1)).toMatchObject({
    status: "cancelled",
    usage: { inputTokens: 12, outputTokens: 3 },
  });
});

test("marks an answer left running by a restart as interrupted", async () => {
  const { threadId } = await setUp(() => scriptedModel(["ok"]));
  const id = newId();
  const { runs } = await state(threadId);
  server.db
    .insert(run)
    .values({
      id,
      threadId,
      agentMemberId: runs[0]?.agentMemberId ?? "",
      status: "running",
      providerId: "",
      model: "",
      startedAt: new Date(),
    })
    .run();
  server.runs.recover();
  const row = server.db.select().from(run).where(eq(run.id, id)).get();
  expect(row?.status).toBe("interrupted");
});

test("streams the journal from the cursor of a reload", async () => {
  const { workspaceId, threadId } = await setUp(() => scriptedModel(["Oui."]));
  const { cursor } = await state(threadId);
  await say(threadId, "Tu es là ?");
  await server.runs.idle();

  const abort = new AbortController();
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/events`,
    { headers: { "last-event-id": String(cursor) }, signal: abort.signal },
  );
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const reader = response.body?.getReader();
  let text = "";
  while (!text.includes('"run.finished"')) {
    const chunk = await reader?.read();
    if (!chunk || chunk.done) break;
    text += new TextDecoder().decode(chunk.value);
  }
  await reader?.cancel();
  abort.abort();
  expect(text).toContain(`id: ${cursor + 1}\n`);
  expect(text).toContain('"delta":"Oui."');
});

test("events hidden from the reader still move its reconnection point", async () => {
  const { workspaceId, threadId } = await setUp(() => scriptedModel(["Oui."]));
  const { cursor } = await state(threadId);
  // An event of a thread this reader cannot read.
  appendEvent(server.db, workspaceId, "message.created", {
    messageId: "m-secret",
    threadId: "thread-elsewhere",
  });
  const abort = new AbortController();
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/events`,
    { headers: { "last-event-id": String(cursor) }, signal: abort.signal },
  );
  const reader = response.body?.getReader();
  let text = "";
  while (!text.includes(`id: ${cursor + 1}`)) {
    const chunk = await reader?.read();
    if (!chunk || chunk.done) break;
    text += new TextDecoder().decode(chunk.value);
  }
  await reader?.cancel();
  abort.abort();
  expect(text).toContain(`id: ${cursor + 1}\n\n`);
  expect(text).not.toContain("m-secret");
});
