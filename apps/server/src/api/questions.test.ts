// Passing a question (D-046): same scenario as the computer tests.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type AgentHeader,
  createAgentResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { folderComputers } from "../computers/testing.ts";
import { newId } from "../db/id.ts";
import { agent, event, member, provider } from "../db/schema.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;
let root: string;

afterEach(async () => {
  await server.cleanup();
  await rm(root, { recursive: true, force: true });
});

/** An agent with a computer, greeted, then driven by the given script. */
async function setUp(
  steps: ScriptedStep[],
  access?: "ask",
  computer = true,
  extra: Partial<AgentHeader> = {},
) {
  root = await mkdtemp(join(tmpdir(), "felis-computers-"));
  const computers = folderComputers(root);
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({
    modelFactory: () => script.model,
    computers,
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
      handle: "moka",
      name: "Moka",
      description: "",
      appearance: { hue: 240, pattern: "solid" },
      provider: "deepseek",
      model: "deepseek-chat",
      body: "Tu es Moka.",
    },
  );
  const body: unknown = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(body));
  const created = createAgentResponseSchema.parse(body);
  await server.runs.idle();
  const row = server.db
    .select({ path: agent.filePath, memberId: member.id })
    .from(agent)
    .innerJoin(member, eq(member.agentId, agent.id))
    .where(eq(agent.handle, "moka"))
    .get();
  const file = await readAgentFile(row?.path ?? "");
  await writeAgentFile(row?.path ?? "", {
    ...file,
    header: {
      ...file.header,
      ...(computer && { computer: true }),
      ...(access && { access }),
      ...extra,
    },
  });
  script = sequenceModel(steps);
  return {
    threadId: created.threadId ?? "",
    home: join(root, row?.memberId ?? ""),
    path: row?.path ?? "",
    computers,
    script: () => script,
  };
}

async function state(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

async function say(threadId: string, bodyMd: string) {
  await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  await server.runs.idle();
}

test("a passed question tells the waiting agent, which goes on", async () => {
  const { threadId, script } = await setUp([
    { tool: { name: "ask_user", input: { question: "Markdown ou CSV ?" } } },
    { text: "Je choisis Markdown." },
  ]);
  await say(threadId, "Fais un rapport.");
  expect((await state(threadId)).runs.at(-1)?.status).toBe("waiting");
  const skipped = await server.browser.post(
    `/api/threads/${threadId}/skip-question`,
    {},
  );
  expect(skipped.status).toBe(200);
  await server.runs.idle();
  expect(script().prompts[1]).toContain("passé ta question sans répondre");
  expect((await state(threadId)).messages.at(-1)?.bodyMd).toBe(
    "Je choisis Markdown.",
  );
});

test("a waiting question keeps waiting across a restart", async () => {
  const { threadId, script } = await setUp([
    { tool: { name: "ask_user", input: { question: "Markdown ou CSV ?" } } },
    { text: "Markdown." },
  ]);
  await say(threadId, "Fais un rapport.");
  const before = server.db
    .select()
    .from(event)
    .where(eq(event.type, "run.waiting"))
    .all();
  expect(before).toHaveLength(1);
  server.runs.recover();
  await server.runs.idle();
  expect((await state(threadId)).runs.at(-1)?.status).toBe("waiting");
  const after = server.db
    .select()
    .from(event)
    .where(eq(event.type, "run.waiting"))
    .all();
  expect(after).toHaveLength(1);
  expect(script().prompts).toHaveLength(1);
});

test("a passed card stays in history as passed", async () => {
  const card = {
    name: "ask_choices",
    input: { question: "Thé ?", options: ["Oui", "Non"], multiple: false },
  };
  const { threadId, script } = await setUp([
    { tool: card },
    { text: "D’accord." },
  ]);
  await say(threadId, "Propose-moi une boisson.");
  await server.browser.post(`/api/threads/${threadId}/skip-question`, {});
  const passed = (await state(threadId)).messages.at(-1)?.card;
  expect(passed).toMatchObject({ kind: "choices", dismissed: true });
  await say(threadId, "Autre chose ?");
  expect(script().prompts.at(-1)).toContain("l’humain a passé cette question");
  const again = await server.browser.post(
    `/api/threads/${threadId}/skip-question`,
    {},
  );
  expect(again.status).toBe(409);
});

test("the questions of an agent's birth can be passed", async () => {
  const card = {
    name: "ask_choices",
    input: { question: "Ton nom ?", options: ["Moka"], multiple: false },
  };
  const { threadId } = await setUp([{ tool: card }], undefined, true, {
    nascent: true,
  });
  await say(threadId, "Bonjour.");
  expect((await state(threadId)).messages.at(-1)?.card).toMatchObject({
    kind: "choices",
  });
  const passed = await server.browser.post(
    `/api/threads/${threadId}/skip-question`,
    {},
  );
  expect(passed.status).toBe(200);
});

test("a newborn wears the cat it was answered with", async () => {
  const card = {
    name: "ask_choices",
    input: {
      question: "Quel chat ?",
      options: ["Bleu", "Roux"],
      multiple: false,
      looks: [{ hue: 240 }, { hue: 45 }],
    },
  };
  const { threadId } = await setUp([{ tool: card }], undefined, true, {
    nascent: true,
  });
  await say(threadId, "Bonjour.");
  await say(threadId, "Roux");
  const asked = (await state(threadId)).messages.find(
    (message) => message.card?.kind === "choices",
  );
  expect(asked?.card).toMatchObject({ appearance: { hue: 45 } });
  const row = server.db
    .select()
    .from(agent)
    .where(eq(agent.handle, "moka"))
    .get();
  const file = await readAgentFile(row?.filePath ?? "");
  expect(file.header.appearance.hue).toBe(45);
});
