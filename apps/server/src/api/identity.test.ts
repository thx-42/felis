import { readFile } from "node:fs/promises";
import {
  agentDetailSchema,
  birthResponseSchema,
  sidebarSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { parseAgentFile } from "../agents/agent-file.ts";
import { agentFilePath } from "../agents/agent-store.ts";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import type { ModelFactory } from "../runs/model.ts";
import { scriptedModel, toolModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

const proposal = {
  name: "Moka",
  handle: "moka",
  title: "Assistante voyages",
  description: "Voyages et agenda",
  instructions: "Tu es Moka. Tu tutoies.",
  appearance: { head: "crown" },
};

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;
let next: () => ReturnType<ModelFactory>;

beforeEach(async () => {
  next = () => toolModel("propose_profile", proposal);
  server = await createSignedInApp({ modelFactory: () => next() });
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
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-very-secret"),
    })
    .run();
});

afterEach(async () => {
  await server.cleanup();
});

async function birth() {
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/agents/birth`,
    { provider: "deepseek", model: "deepseek-chat" },
  );
  expect(response.status).toBe(201);
  const born = birthResponseSchema.parse(await response.json());
  await server.runs.idle();
  return born;
}

function discard(path: string) {
  return server.browser.get(path, { method: "DELETE" });
}

async function messages(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

async function members() {
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/sidebar`,
  );
  return sidebarSchema.parse(await response.json());
}

function apply(agentId: string, body: Record<string, unknown>) {
  return server.browser.post(`/api/agents/${agentId}/profile`, body);
}

async function fileOf(handle: string) {
  const path = agentFilePath(server.dataDir, workspaceId, handle);
  return parseAgentFile(await readFile(path, "utf8"));
}

async function proposed() {
  const born = await birth();
  const [message] = (await messages(born.threadId)).messages;
  if (message?.card?.kind !== "profile") throw new Error("no proposal");
  return { ...born, messageId: message.id, card: message.card };
}

test("shows the choices a newborn agent offers", async () => {
  next = () =>
    toolModel(
      "ask_choices",
      { question: "À quoi t’aider ?", options: ["Agenda"], multiple: true },
      "Salut !",
    );
  const born = await birth();
  const [message] = (await messages(born.threadId)).messages;
  expect(message).toMatchObject({
    bodyMd: "Salut !",
    card: { kind: "choices", question: "À quoi t’aider ?", multiple: true },
  });
  const agent = (await members()).members.find((m) => m.kind === "agent");
  expect(agent).toMatchObject({ nascent: true, displayName: "Nouvel agent" });
});

test("wears at once the look a newborn asks about", async () => {
  next = () =>
    toolModel(
      "ask_choices",
      {
        question: "Ce style ?",
        options: ["Oui", "Non"],
        multiple: false,
        appearance: { head: "crown" },
      },
      "Regarde.",
    );
  await birth();
  const { header } = await fileOf("nouveau1");
  expect(header).toMatchObject({ nascent: true, name: "Nouvel agent" });
  expect(header.appearance.head).toBe("crown");
});

test("changes nothing until the human applies the proposal", async () => {
  const { card } = await proposed();
  expect(card).toMatchObject({ handle: "moka", applied: false });
  expect(card.appearance.head).toBe("crown");
  expect((await fileOf("nouveau1")).header.name).toBe("Nouvel agent");
});

test("applies it: renames the agent and has it greet #général", async () => {
  const { agentId, threadId, messageId, card } = await proposed();
  next = () => scriptedModel(["Salut, je suis Moka."]);
  const response = await apply(agentId, {
    name: "Moka",
    handle: "moka",
    appearance: card.appearance,
    messageId,
  });
  expect(response.status).toBe(200);
  expect(agentDetailSchema.parse(await response.json()).file).toMatchObject({
    header: {
      handle: "moka",
      name: "Moka",
      title: "Assistante voyages",
      description: "Voyages et agenda",
    },
    body: "Tu es Moka. Tu tutoies.",
  });
  expect((await fileOf("moka")).header.nascent).toBeUndefined();
  await expect(fileOf("nouveau1")).rejects.toThrow();
  await server.runs.idle();

  const [room] = (await members()).rooms;
  const welcome = await messages(room?.mainThreadId ?? "");
  expect(welcome.messages[0]?.bodyMd).toBe("Salut, je suis Moka.");
  expect((await messages(threadId)).messages[0]?.card).toMatchObject({
    applied: true,
  });
  const free = await server.browser.get("/api/handles/nouveau1");
  expect(await free.json()).toEqual({ available: true });

  const again = await apply(agentId, {
    name: "Moka",
    handle: "moka",
    appearance: card.appearance,
    messageId,
  });
  expect(again.status).toBe(404);
});

test("refuses a taken handle and leaves the agent as it was", async () => {
  const { agentId, messageId, card } = await proposed();
  const response = await apply(agentId, {
    name: "Moka",
    handle: "teo",
    appearance: card.appearance,
    messageId,
  });
  expect(response.status).toBe(409);
  expect((await fileOf("nouveau1")).header.nascent).toBe(true);
});

test("fails the run when the proposal is malformed and says nothing", async () => {
  next = () => toolModel("propose_profile", { name: "Moka" });
  const born = await birth();
  const state = await messages(born.threadId);
  expect(state.messages).toEqual([]);
  expect(state.runs[0]).toMatchObject({ status: "error" });
  expect(state.runs[0]?.error).toContain("mal formé");
});

test("leaves no trace of a birth that is given up", async () => {
  next = () => scriptedModel(["Salut !"]);
  const before = await members();
  const born = await birth();
  const gone = await discard(`/api/agents/${born.agentId}/birth`);
  expect(gone.status).toBe(204);
  expect((await members()).members).toEqual(before.members);
  const thread = await server.browser.get(
    `/api/threads/${born.threadId}/messages`,
  );
  expect(thread.status).toBe(404);
  // Its placeholder handle is free again for the next one.
  const again = await birth();
  expect((await members()).members.map((m) => m.handle)).toContain("nouveau1");
  expect(again.agentId).not.toBe(born.agentId);
});

test("refuses to erase an agent that has its identity", async () => {
  const born = await proposed();
  await apply(born.agentId, {
    name: "Moka",
    handle: "moka",
    appearance: born.card.appearance,
    messageId: born.messageId,
  });
  await server.runs.idle();
  const kept = await discard(`/api/agents/${born.agentId}/birth`);
  expect(kept.status).toBe(409);
  expect((await members()).members.map((m) => m.handle)).toContain("moka");
});

test("two acceptances of one proposal at once: one applies, the other is refused", async () => {
  const { agentId, messageId, card } = await proposed();
  next = () => scriptedModel(["Salut."]);
  const choose = (name: string) =>
    apply(agentId, {
      name,
      handle: "nouveau1",
      appearance: card.appearance,
      messageId,
    });
  const answers = await Promise.all([choose("Moka"), choose("Pixel")]);
  expect(answers.map((one) => one.status).sort()).toEqual([200, 404]);
  const kept = answers[0]?.status === 200 ? "Moka" : "Pixel";
  expect((await fileOf("nouveau1")).header.name).toBe(kept);
  await server.runs.idle();
});
