import {
  createAgentResponseSchema,
  type DevtoolsEntry,
  type DevtoolsTrace,
  devtoolsReplayOptionsSchema,
  devtoolsReplayResultSchema,
  devtoolsTraceSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { provider, run, toolCall } from "../db/schema.ts";
import type { ModelFactory } from "../runs/model.ts";
import { scriptedModel, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";
import type { AppOptions } from "./testing-options.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
type RequestEntry = Extract<DevtoolsEntry, { type: "REQUEST" }>;
let server: Server;

afterEach(async () => {
  await server.cleanup();
});

async function createWorkspace() {
  const response = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  return workspaceSchema.parse(await response.json()).id;
}

async function createAgent(workspaceId: string) {
  const providerId = newId();
  server.db
    .insert(provider)
    .values({
      id: providerId,
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-very-secret"),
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
  return { providerId, threadId };
}

async function setUp(
  options: AppOptions,
  next: () => ReturnType<ModelFactory>,
) {
  let current: () => ReturnType<ModelFactory> = () => scriptedModel(["Salut."]);
  const inputs: Parameters<ModelFactory>[0][] = [];
  server = await createSignedInApp({
    ...options,
    modelFactory: (input) => {
      inputs.push(input);
      return current();
    },
  });
  const workspaceId = await createWorkspace();
  const { providerId, threadId } = await createAgent(workspaceId);
  await server.runs.idle();
  current = next;
  return {
    threadId,
    workspaceId,
    providerId,
    inputs,
    setModel: (model: () => ReturnType<ModelFactory>) => {
      current = model;
    },
  };
}

async function postMessage(threadId: string, bodyMd: string) {
  await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  await server.runs.idle();
}

async function fetchTrace(threadId: string): Promise<DevtoolsTrace> {
  const response = await server.browser.get(
    `/api/devtools/threads/${threadId}`,
  );
  return devtoolsTraceSchema.parse(await response.json());
}

function lastRequest(trace: DevtoolsTrace): RequestEntry {
  const found = trace.entries
    .filter((entry) => entry.type === "REQUEST")
    .at(-1);
  if (found?.type !== "REQUEST") throw new Error("no request recorded");
  return found;
}

function toolNameOf(trace: DevtoolsTrace): string {
  const entry = trace.entries.find((one) => one.type === "TOOLS");
  return entry?.type === "TOOLS"
    ? (entry.names[0] ?? "list_skills")
    : "list_skills";
}

async function replayOptions(threadId: string, stepId: string) {
  const response = await server.browser.get(
    `/api/devtools/threads/${threadId}/steps/${stepId}/replay`,
  );
  return devtoolsReplayOptionsSchema.parse(await response.json());
}

test("replaying proposes the tool call without running it and omits a message", async () => {
  const state = await setUp({ nightly: "0.5.0-nightly.202612170230" }, () =>
    scriptedModel(["Oui."]),
  );
  await postMessage(state.threadId, "Quels skills as-tu ?");
  const trace = await fetchTrace(state.threadId);
  const request = lastRequest(trace);
  const toolName = toolNameOf(trace);
  const script = sequenceModel([{ tool: { name: toolName, input: {} } }]);
  state.setModel(() => script.model);
  const options = await replayOptions(state.threadId, request.id);
  const message = options.pieces.find(
    (piece) =>
      piece.kind === "message" && piece.excerpt.includes("Quels skills"),
  );
  expect(message).toBeDefined();
  const beforeCalls = server.db.select().from(toolCall).all().length;
  const beforeRuns = server.db.select().from(run).all().length;

  const response = await server.browser.post(
    `/api/devtools/threads/${state.threadId}/replay`,
    {
      requestId: request.id,
      model: { provider: "deepseek", model: "deepseek-reasoner" },
      omit: message === undefined ? [] : [message.id],
    },
  );
  expect(response.status).toBe(200);
  const result = devtoolsReplayResultSchema.parse(await response.json());
  expect(result.model).toBe("deepseek-reasoner");
  expect(state.inputs.at(-1)?.modelId).toBe("deepseek-reasoner");
  expect(result.after.toolCalls).toHaveLength(1);
  expect(result.after.toolCalls[0]?.toolName).toBe(toolName);
  expect(result.sameToolCall).toBe(false);
  expect(script.prompts).toHaveLength(1);
  expect(script.prompts[0]).not.toContain("Quels skills as-tu");
  expect(server.db.select().from(toolCall).all()).toHaveLength(beforeCalls);
  expect(server.db.select().from(run).all()).toHaveLength(beforeRuns);
});

test("the trace shows a request's cost once the account has a price", async () => {
  const state = await setUp({ nightly: "0.5.0-nightly.202612170230" }, () =>
    scriptedModel(["Oui."]),
  );
  await postMessage(state.threadId, "Bonjour");
  const trace = await fetchTrace(state.threadId);
  const request = lastRequest(trace);
  expect(request.costUsd ?? null).toBeNull();
  expect(trace.costUsd ?? null).toBeNull();

  server.db
    .update(provider)
    .set({ inputPricePerMillion: 1, outputPricePerMillion: 2 })
    .where(eq(provider.id, state.providerId))
    .run();
  const priced = await fetchTrace(state.threadId);
  const pricedRequest = priced.entries.find((entry) => entry.id === request.id);
  if (pricedRequest?.type !== "REQUEST") throw new Error("no request");
  const input = request.inputTokens ?? 0;
  const output = request.outputTokens ?? 0;
  expect(pricedRequest.costUsd).toBeCloseTo(
    (input * 1 + output * 2) / 1_000_000,
    9,
  );
  expect(priced.costUsd).not.toBeNull();
});

test("only the nightly's administrator may replay a request", async () => {
  const state = await setUp({ nightly: "0.5.0-nightly.202612170230" }, () =>
    scriptedModel(["Oui."]),
  );
  await postMessage(state.threadId, "Bonjour");
  const request = lastRequest(await fetchTrace(state.threadId));
  const other = await server.signInSecondAccount();
  const refused = await other.post(
    `/api/devtools/threads/${state.threadId}/replay`,
    { requestId: request.id },
  );
  expect(refused.status).toBe(403);
  const refusedOptions = await other.get(
    `/api/devtools/threads/${state.threadId}/steps/${request.id}/replay`,
  );
  expect(refusedOptions.status).toBe(403);
});

test("a replay refuses a subscription account", async () => {
  const state = await setUp({ nightly: "0.5.0-nightly.202612170230" }, () =>
    scriptedModel(["Oui."]),
  );
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId: state.workspaceId,
      preset: "chatgpt",
      name: "chatgpt",
      baseUrl: "https://chatgpt.example.test",
      apiKeyRef: null,
      monthlyPrice: 20,
    })
    .run();
  await postMessage(state.threadId, "Bonjour");
  const request = lastRequest(await fetchTrace(state.threadId));
  const response = await server.browser.post(
    `/api/devtools/threads/${state.threadId}/replay`,
    {
      requestId: request.id,
      model: { provider: "chatgpt", model: "gpt-5" },
    },
  );
  expect(response.status).toBe(422);
  const body = (await response.json()) as { code: string };
  expect(body.code).toBe("PROVIDER_NOT_API_KEY");
});
