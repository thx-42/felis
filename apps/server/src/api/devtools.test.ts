import {
  createAgentResponseSchema,
  type DevtoolsLive,
  devtoolsLiveSchema,
  devtoolsTraceSchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import {
  devtoolsBlob,
  devtoolsStep,
  provider,
  run,
  user,
} from "../db/schema.ts";
import { createLiveHub } from "../devtools/live.ts";
import { pruneDevtoolsBlobs } from "../devtools/prune.ts";
import { emptyComposition } from "../devtools/trace-sizes.ts";
import type { ModelFactory } from "../runs/model.ts";
import {
  scriptedModel,
  sequenceModel,
  stallingModel,
} from "../runs/testing.ts";
import { liveSnapshot } from "./devtools-live.ts";
import { createSignedInApp } from "./testing.ts";
import type { AppOptions } from "./testing-options.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;

afterEach(async () => {
  await server.cleanup();
});

/** A workspace and its agent, whose greeting has ended; then the given model answers. */
async function setUp(
  options: AppOptions,
  next: () => ReturnType<ModelFactory>,
) {
  let current: () => ReturnType<ModelFactory> = () => scriptedModel(["Salut."]);
  server = await createSignedInApp({
    ...options,
    modelFactory: () => current(),
  });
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
  current = next;
  return threadId;
}

test("a nightly's devtools show what each model call was sent and what the agent did", async () => {
  const script = sequenceModel([
    { text: "Je regarde. ", tool: { name: "list_skills", input: {} } },
    { text: "Aucun skill pour l'instant." },
  ]);
  const threadId = await setUp(
    { nightly: "0.5.0-nightly.202612170210" },
    () => script.model,
  );
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Quels skills as-tu ?",
  });
  await server.runs.idle();

  const response = await server.browser.get(
    `/api/devtools/threads/${threadId}`,
  );
  expect(response.status).toBe(200);
  const trace = devtoolsTraceSchema.parse(await response.json());
  const types = trace.entries.map((entry) => entry.type);
  expect(trace.version).toBe("0.5.0-nightly.202612170210");
  expect(trace.runs.every((run) => run.traced)).toBe(true);

  const system = trace.entries.find((entry) => entry.type === "SYSTEM");
  expect(system?.content).toContain("Tu es Minou.");
  const tools = trace.entries.find((entry) => entry.type === "TOOLS");
  expect(tools?.type === "TOOLS" && tools.names).toContain("list_skills");
  const asked = trace.entries.find(
    (entry) =>
      entry.type === "USER" && entry.content === "Quels skills as-tu ?",
  );
  expect(asked).toBeDefined();

  // The question's run: two model calls around the tool, all in order.
  const after = types.slice(asked ? trace.entries.indexOf(asked) : 0);
  expect(after).toEqual(
    expect.arrayContaining(["REQUEST", "CALL", "AUTH", "RESULT", "RESPONSE"]),
  );
  expect(after.indexOf("CALL")).toBeLessThan(after.indexOf("RESULT"));
  const requests = trace.entries.filter((entry) => entry.type === "REQUEST");
  const last = requests.at(-1);
  if (last?.type !== "REQUEST") throw new Error("no request recorded");
  expect(last.model).toBe("deepseek-chat");
  expect(last.inputTokens).toBe(12);
  expect(last.measured).toBe(true);
  // The second call carried the tool's call and result too.
  const sentCount = (entry: (typeof requests)[number] | undefined) =>
    (entry?.raw as { sentMessages: number } | undefined)?.sentMessages ?? 0;
  expect(sentCount(last)).toBe(sentCount(requests.at(-2)) + 2);
  expect(
    requests.map((entry) => entry.type === "REQUEST" && entry.index),
  ).toEqual(requests.map((_, index) => index + 1));

  // The instructions and the tool list are stored once for all the steps.
  const steps = server.db.select().from(devtoolsStep).all();
  const blobs = server.db.select().from(devtoolsBlob).all();
  const sent = steps.reduce(
    (sum, step) => sum + step.messageHashes.length + 3,
    0,
  );
  expect(blobs.length).toBeLessThan(sent);
});

test("the texts of deleted runs are freed while those still used are kept", async () => {
  const threadId = await setUp({ nightly: "0.5.0-nightly.202612170210" }, () =>
    scriptedModel(["Oui."]),
  );
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Ça va ?",
  });
  await server.runs.idle();
  const blobs = () => server.db.select().from(devtoolsBlob).all().length;
  const recorded = blobs();
  expect(pruneDevtoolsBlobs(server.db)).toBe(0);
  expect(blobs()).toBe(recorded);

  server.db.delete(run).run();
  expect(server.db.select().from(devtoolsStep).all()).toEqual([]);
  expect(pruneDevtoolsBlobs(server.db)).toBe(recorded);
  expect(blobs()).toBe(0);
});

test("only a nightly's administrator reads the devtools", async () => {
  const threadId = await setUp({ nightly: "0.5.0-nightly.202612170210" }, () =>
    scriptedModel(["Oui."]),
  );
  const other = await server.signInSecondAccount();
  const refused = await other.get(`/api/devtools/threads/${threadId}`);
  expect(refused.status).toBe(403);

  // Even the instance administrator cannot read a thread outside their access.
  const otherSpace = workspaceSchema.parse(
    await (
      await other.post("/api/workspaces", {
        name: "Ailleurs",
        icon: "A",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  );
  const sidebar = sidebarSchema.parse(
    await (await other.get(`/api/workspaces/${otherSpace.id}/sidebar`)).json(),
  );
  const foreignThreadId = sidebar.rooms[0]?.mainThreadId;
  if (!foreignThreadId) throw new Error("missing foreign thread");
  const forbidden = await server.browser.get(
    `/api/devtools/threads/${foreignThreadId}`,
  );
  expect([403, 404]).toContain(forbidden.status);
});

test("a stable version neither records model calls nor serves the devtools", async () => {
  const threadId = await setUp({}, () => scriptedModel(["Oui."]));
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Ça va ?",
  });
  await server.runs.idle();
  const response = await server.browser.get(
    `/api/devtools/threads/${threadId}`,
  );
  expect(response.status).toBe(404);
  expect(server.db.select().from(devtoolsStep).all()).toEqual([]);
});

/** Reads the live stream until a snapshot matches. */
async function liveUntil(
  response: Response,
  done: (live: DevtoolsLive) => boolean,
): Promise<DevtoolsLive> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("no live stream");
  let text = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) throw new Error("the live stream ended");
    text += new TextDecoder().decode(chunk.value);
    for (const line of text.split("\n")) {
      if (!line.startsWith("data: ")) continue;
      const live = devtoolsLiveSchema.parse(JSON.parse(line.slice(6)));
      if (done(live)) {
        await reader.cancel();
        return live;
      }
    }
    text = text.slice(text.lastIndexOf("\n") + 1);
  }
}

test("the live tab shows what an agent is writing, then the run that ended", async () => {
  const threadId = await setUp({ nightly: "0.5.0-nightly.202612170210" }, () =>
    stallingModel("Je regarde le journal"),
  );
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "La nightly est cassée ?",
  });
  const writing = await liveUntil(
    await server.browser.get("/api/devtools/live"),
    (live) => live.runs.some((one) => one.blocks.length > 0),
  );
  const [running] = writing.runs;
  expect(running).toMatchObject({
    threadId,
    agent: "minou",
    model: "deepseek-chat",
    phase: "writing",
    step: 1,
    canStop: true,
    blocks: [{ kind: "text", text: "Je regarde le journal" }],
  });
  expect(running?.composition.system).toBeGreaterThan(0);

  await server.browser.post(`/api/runs/${running?.runId}/cancel`, {});
  await server.runs.idle();
  const ended = await liveUntil(
    await server.browser.get("/api/devtools/live"),
    () => true,
  );
  expect(ended.runs).toEqual([]);
  expect(ended.last).toMatchObject({ runId: running?.runId, agent: "minou" });

  const other = await server.signInSecondAccount();
  expect((await other.get("/api/devtools/live")).status).toBe(403);
});

test("the live tab hides the runs of threads the reader cannot read", async () => {
  const threadId = await setUp({ nightly: "0.5.0-nightly.202612170210" }, () =>
    scriptedModel(["Ok."]),
  );
  const live = createLiveHub();
  const start = {
    runId: "run-1",
    threadId,
    title: "",
    channel: null,
    agent: "minou",
    model: "deepseek-chat",
    composition: emptyComposition(),
  };
  live.stepStarted(start);
  live.runEnded("run-1");
  live.stepStarted({ ...start, runId: "run-2" });
  const owner = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  const mine = liveSnapshot(server.db, live, owner);
  expect(mine.runs.map((one) => one.runId)).toEqual(["run-2"]);
  expect(mine.last?.runId).toBe("run-1");
  const stranger = liveSnapshot(server.db, live, "someone-else");
  expect(stranger).toMatchObject({ runs: [], last: null });
});
