import {
  meSchema,
  workspaceCardSchema,
  workspaceSchema,
  z,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import { channel, member, message, provider, thread } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let messageId: string;
let sourceProviderId: string;
let authorMemberId: string;
let threadId: string;

beforeEach(async () => {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  authorMemberId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  threadId =
    server.db
      .select({ id: thread.id })
      .from(thread)
      .innerJoin(channel, eq(channel.id, thread.channelId))
      .where(eq(channel.workspaceId, ws))
      .get()?.id ?? "";
  const space = workspaceSchema.parse(
    await (await server.browser.post("/api/me/space", {})).json(),
  );
  sourceProviderId = newId();
  server.db
    .insert(provider)
    .values({
      id: sourceProviderId,
      workspaceId: space.id,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(space.id, "key", "sk-personal"),
    })
    .run();
  messageId = postMessage(server.db, {
    threadId,
    authorMemberId,
    bodyMd: "Créons un workspace ?",
    card: { kind: "workspace", name: "Maison" },
  }).id;
});

afterEach(async () => {
  await server.cleanup();
});

const answer = (body: Record<string, unknown>) =>
  server.browser.post(`/api/workspace-cards/${messageId}`, body);

const outcome = () => {
  const row = server.db
    .select({ card: message.card })
    .from(message)
    .where(eq(message.id, messageId))
    .get();
  return workspaceCardSchema.parse(row?.card).outcome;
};

const createBody = {
  choice: "create",
  workspace: {
    name: "Atelier",
    icon: "A",
    locale: "fr",
    timezone: "Europe/Paris",
  },
};

test("creating a workspace from a card opens it and lends personal providers", async () => {
  const response = await answer(createBody);
  expect(response.status).toBe(201);
  const { workspace: created } = z
    .object({ workspace: workspaceSchema })
    .parse(await response.json());
  expect(created).toMatchObject({ name: "Atelier" });

  const me = meSchema.parse(await (await server.browser.get("/api/me")).json());
  expect(me.workspaces.map((ws) => ws.id)).toContain(created.id);

  const lent = server.db
    .select({ lentFromId: provider.lentFromId })
    .from(provider)
    .where(eq(provider.workspaceId, created.id))
    .get();
  expect(lent?.lentFromId).toBe(sourceProviderId);
  expect(outcome()).toEqual({
    kind: "created",
    workspaceId: created.id,
    name: "Atelier",
  });

  const again = await answer(createBody);
  expect(again.status).toBe(409);
  expect(await again.json()).toMatchObject({ code: "WORKSPACE_CARD_ANSWERED" });
});

test("declining a workspace card records the refusal", async () => {
  const response = await answer({ choice: "decline" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({});
  expect(outcome()).toEqual({ kind: "declined" });
});

test("a third party who cannot write in the thread is rejected", async () => {
  const other = await server.signInSecondAccount();
  const response = await other.post(`/api/workspace-cards/${messageId}`, {
    choice: "decline",
  });
  expect(response.status).toBe(404);
});

test("an unknown message answers 404", async () => {
  const response = await server.browser.post("/api/workspace-cards/missing", {
    choice: "decline",
  });
  expect(response.status).toBe(404);
});

test("a message that is not a workspace card answers 404", async () => {
  const plain = postMessage(server.db, {
    threadId,
    authorMemberId,
    bodyMd: "Une simple note.",
  });
  const response = await server.browser.post(
    `/api/workspace-cards/${plain.id}`,
    { choice: "decline" },
  );
  expect(response.status).toBe(404);
});
