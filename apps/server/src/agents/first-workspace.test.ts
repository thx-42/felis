import {
  birthResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { insertThread } from "../chat/branch.ts";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import { member, provider } from "../db/schema.ts";
import { toolModel } from "../runs/testing.ts";

const proposal = {
  name: "Moka",
  handle: "moka",
  title: "Assistante voyages",
  description: "Voyages et agenda",
  instructions: "Tu es Moka. Tu tutoies.",
  appearance: { head: "crown" },
};

const offer =
  "Je suis ton agent personnel : je ne travaille que pour toi, où que tu sois. Pour organiser ton travail avec plusieurs agents, et avec d'autres personnes si tu veux, on peut ouvrir un workspace. Tu veux le créer maintenant ?";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

beforeEach(async () => {
  server = await createSignedInApp({
    modelFactory: () => toolModel("propose_profile", proposal),
  });
});
afterEach(() => server.cleanup());

async function messages(threadId: string) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json());
}

function workspaceCards(state: Awaited<ReturnType<typeof messages>>) {
  return state.messages.filter((entry) => entry.card?.kind === "workspace");
}

async function bornPersonalAgent() {
  const opened = await server.browser.post("/api/me/space", {});
  const { id: spaceId } = workspaceSchema.parse(await opened.json());
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId: spaceId,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(spaceId, "key", "sk-very-secret"),
    })
    .run();
  const response = await server.browser.post(
    `/api/workspaces/${spaceId}/agents/birth`,
    { personal: true, provider: "deepseek", model: "deepseek-chat" },
  );
  expect(response.status).toBe(201);
  const born = birthResponseSchema.parse(await response.json());
  await server.runs.idle();
  const [message] = (await messages(born.threadId)).messages;
  if (message?.card?.kind !== "profile") throw new Error("no proposal");
  return { spaceId, ...born, messageId: message.id, card: message.card };
}

function apply(agentId: string, body: Record<string, unknown>) {
  return server.browser.post(`/api/agents/${agentId}/profile`, body);
}

test("offers a workspace card in the profile thread of a first personal agent", async () => {
  const { spaceId, agentId, threadId, messageId, card } =
    await bornPersonalAgent();
  const response = await apply(agentId, {
    name: proposal.name,
    handle: proposal.handle,
    appearance: card.appearance,
    messageId,
  });
  expect(response.status).toBe(200);
  await server.runs.idle();

  const offers = workspaceCards(await messages(threadId));
  expect(offers).toHaveLength(1);
  expect(offers[0]).toMatchObject({
    bodyMd: offer,
    card: { kind: "workspace", name: "Maison" },
  });
  const author = server.db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, spaceId), eq(member.agentId, agentId)))
    .get();
  expect(offers[0]?.authorMemberId).toBe(author?.id);
});

test("does not offer it again when another profile is applied", async () => {
  const { agentId, threadId, messageId, card } = await bornPersonalAgent();
  expect(
    (
      await apply(agentId, {
        name: proposal.name,
        handle: proposal.handle,
        appearance: card.appearance,
        messageId,
      })
    ).status,
  ).toBe(200);
  await server.runs.idle();

  const sent = await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Change ton nom.",
  });
  expect(sent.status).toBe(201);
  await server.runs.idle();
  const next = (await messages(threadId)).messages.find(
    (entry) => entry.card?.kind === "profile" && !entry.card.applied,
  );
  if (next?.card?.kind !== "profile") throw new Error("no second proposal");
  const again = await apply(agentId, {
    name: "Pixel",
    handle: "pixel",
    appearance: next.card.appearance,
    messageId: next.id,
  });
  expect(again.status).toBe(200);
  await server.runs.idle();

  expect(workspaceCards(await messages(threadId))).toHaveLength(1);
});

test("does not offer again when a non-nascent profile is edited in a new thread", async () => {
  const { spaceId, agentId, threadId, messageId, card } =
    await bornPersonalAgent();
  const first = await apply(agentId, {
    name: proposal.name,
    handle: proposal.handle,
    appearance: card.appearance,
    messageId,
  });
  expect(first.status).toBe(200);
  await server.runs.idle();
  expect(workspaceCards(await messages(threadId))).toHaveLength(1);

  // The agent writes in a fresh thread, where no workspace card exists.
  const authorId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, spaceId), eq(member.agentId, agentId)))
      .get()?.id ?? "";
  const fresh = insertThread(server.db, threadId, {
    memberId: authorId,
    title: "Nouveau fil",
  });
  postMessage(server.db, {
    threadId: fresh.id,
    authorMemberId: authorId,
    bodyMd: "Une note ailleurs.",
  });

  // Editing the now non-nascent profile must not re-offer a workspace.
  const again = await apply(agentId, {
    name: "Pixel",
    handle: proposal.handle,
    appearance: card.appearance,
  });
  expect(again.status).toBe(200);
  await server.runs.idle();

  expect(workspaceCards(await messages(fresh.id))).toEqual([]);
  expect(workspaceCards(await messages(threadId))).toHaveLength(1);
});

test("says nothing when the person already has a shared workspace", async () => {
  const { agentId, threadId, messageId, card } = await bornPersonalAgent();
  const shared = await server.browser.post("/api/workspaces", {
    name: "Club",
    icon: "C",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  expect(shared.status).toBe(201);
  expect(
    (
      await apply(agentId, {
        name: proposal.name,
        handle: proposal.handle,
        appearance: card.appearance,
        messageId,
      })
    ).status,
  ).toBe(200);
  await server.runs.idle();

  expect(workspaceCards(await messages(threadId))).toEqual([]);
});

test("offers it too when the profile is filled in by hand", async () => {
  const { agentId, threadId, card } = await bornPersonalAgent();
  const response = await apply(agentId, {
    name: "Pixel",
    handle: "pixel",
    appearance: card.appearance,
  });
  expect(response.status).toBe(200);
  await server.runs.idle();

  expect(workspaceCards(await messages(threadId))).toHaveLength(1);
});

test("says nothing for a second personal agent even without a shared workspace", async () => {
  const first = await bornPersonalAgent();
  expect(
    (
      await apply(first.agentId, {
        name: proposal.name,
        handle: proposal.handle,
        appearance: first.card.appearance,
        messageId: first.messageId,
      })
    ).status,
  ).toBe(200);
  await server.runs.idle();
  expect(workspaceCards(await messages(first.threadId))).toHaveLength(1);

  const response = await server.browser.post(
    `/api/workspaces/${first.spaceId}/agents/birth`,
    { personal: true, provider: "deepseek", model: "deepseek-chat" },
  );
  expect(response.status).toBe(201);
  const second = birthResponseSchema.parse(await response.json());
  await server.runs.idle();
  const [message] = (await messages(second.threadId)).messages;
  if (message?.card?.kind !== "profile") throw new Error("no proposal");

  const applied = await apply(second.agentId, {
    name: "Pixel",
    handle: "pixel",
    appearance: message.card.appearance,
    messageId: message.id,
  });
  expect(applied.status).toBe(200);
  await server.runs.idle();

  expect(workspaceCards(await messages(second.threadId))).toEqual([]);
});
