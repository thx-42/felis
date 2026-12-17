import {
  createAgentResponseSchema,
  messageSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { provider, run } from "../db/schema.ts";
import type { ModelFactory } from "../runs/model.ts";
import { scriptedModel, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;

afterEach(async () => {
  await server.cleanup();
});

/** A model whose first step waits until the test lets it go on. */
function heldModel() {
  const sequence = sequenceModel([
    { text: "Je regarde. ", tool: { name: "list_skills", input: {} } },
    { text: "Voilà." },
  ]);
  const started = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const original = sequence.model.doStream.bind(sequence.model);
  let first = true;
  sequence.model.doStream = async (options) => {
    if (first) {
      first = false;
      started.resolve();
      await gate.promise;
    }
    return original(options);
  };
  return { ...sequence, started: started.promise, release: gate.resolve };
}

async function setUp(model: () => ReturnType<ModelFactory>) {
  let current = () => scriptedModel(["Salut."]);
  server = await createSignedInApp({ modelFactory: () => current() });
  const { id: workspaceId } = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  );
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-test"),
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
  return threadId;
}

function say(threadId: string, body: Record<string, unknown>) {
  return server.browser.post(`/api/threads/${threadId}/messages`, body);
}

async function messages(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json()).messages;
}

test("a message sent now reaches the working agent at its next step", async () => {
  const held = heldModel();
  const threadId = await setUp(() => held.model);
  await say(threadId, { bodyMd: "Liste tes compétences" });
  await held.started;
  const sent = await say(threadId, {
    bodyMd: "Et en anglais",
  });
  expect(await sent.json()).toMatchObject({ pending: "now" });
  held.release();
  await server.runs.idle();

  expect(held.prompts[0]).not.toContain("Et en anglais");
  expect(held.prompts[1]).toContain("@teo : Et en anglais");
  // Read during the run: no second answer, nothing left waiting.
  expect(held.prompts).toHaveLength(2);
  const list = await messages(threadId);
  expect(list.find((m) => m.bodyMd === "Et en anglais")?.pending).toBe(
    undefined,
  );
});

test("a message sent for later waits for the run's end, then gets its answer", async () => {
  const held = heldModel();
  const threadId = await setUp(() => held.model);
  await say(threadId, { bodyMd: "Liste tes compétences" });
  await held.started;
  await say(threadId, { bodyMd: "Ensuite, résume", delivery: "later" });
  held.release();
  await server.runs.idle();

  expect(held.prompts[1]).not.toContain("Ensuite, résume");
  expect(held.prompts[2]).toContain("@teo : Ensuite, résume");
  expect(server.db.select().from(run).all()).toHaveLength(3);
});

test("a message left waiting is answered even when the turn is stopped", async () => {
  const held = heldModel();
  const threadId = await setUp(() => held.model);
  await say(threadId, { bodyMd: "Liste tes compétences" });
  await held.started;
  await say(threadId, { bodyMd: "Ensuite, résume", delivery: "later" });
  const [working] = server.db
    .select({ id: run.id })
    .from(run)
    .where(eq(run.status, "running"))
    .all();
  const cancelled = server.browser.post(`/api/runs/${working?.id}/cancel`, {});
  held.release();
  await cancelled;
  await server.runs.idle();

  expect(held.prompts.at(-1)).toContain("@teo : Ensuite, résume");
});

test("a reply quotes the message it answers and wakes its agent", async () => {
  const sequence = sequenceModel([{ text: "D'accord." }]);
  const threadId = await setUp(() => sequence.model);
  const greeting = (await messages(threadId)).find((m) => m.runId !== null);
  await say(threadId, { bodyMd: "Précise", replyToId: greeting?.id });
  await server.runs.idle();

  expect(sequence.prompts[0]).toContain("(en réponse à @minou : « Salut. »)");
  const unknown = await say(threadId, { bodyMd: "?", replyToId: "nope" });
  expect(unknown.status).toBe(404);
});

test("a waiting message sent now by its author is read at the next step", async () => {
  const held = heldModel();
  const threadId = await setUp(() => held.model);
  await say(threadId, { bodyMd: "Liste tes compétences" });
  await held.started;
  const waiting = messageSchema.parse(
    await (await say(threadId, { bodyMd: "Vite", delivery: "later" })).json(),
  );
  const now = await server.browser.post(`/api/messages/${waiting.id}/now`, {});
  expect(now.status).toBe(200);
  held.release();
  await server.runs.idle();

  expect(held.prompts[1]).toContain("@teo : Vite");
  // Read in the run: no answer of its own afterwards.
  expect(held.prompts).toHaveLength(2);
  const again = await server.browser.post(
    `/api/messages/${waiting.id}/now`,
    {},
  );
  expect(again.status).toBe(404);
});
