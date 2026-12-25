import { readFile } from "node:fs/promises";
import {
  birthResponseSchema,
  threadStateSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { newId } from "../db/id.ts";
import { agent, provider } from "../db/schema.ts";
import { parseAgentFile } from "./agent-file.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let calls = 0;

beforeEach(async () => {
  calls = 0;
  server = await createSignedInApp({
    modelFactory: () => {
      calls += 1;
      throw new Error("no model is needed to adopt");
    },
  });
});
afterEach(() => server.cleanup());

function addProvider(workspaceId: string) {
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
}

async function ownSpace() {
  const opened = await server.browser.post("/api/me/space", {});
  const { id } = workspaceSchema.parse(await opened.json());
  addProvider(id);
  return id;
}

const adopt = (ws: string, name: string, help = "papers") =>
  server.browser.post(`/api/workspaces/${ws}/agents/adopt`, {
    name,
    help,
    appearance: { hue: 275, pattern: "stripes" },
    provider: "deepseek",
    model: "deepseek-chat",
  });

test("an adopted agent is one's own, dressed, and greets without a model", async () => {
  const response = await adopt(await ownSpace(), "Félix");
  expect(response.status).toBe(201);
  const born = birthResponseSchema.parse(await response.json());
  await server.runs.idle();

  const row = server.db
    .select()
    .from(agent)
    .where(eq(agent.id, born.agentId))
    .get();
  expect(row?.handle).toBe("felix");
  expect(row?.ownerUserId).toBeTruthy();
  const file = parseAgentFile(await readFile(row?.filePath ?? "", "utf8"));
  expect(file.header).toMatchObject({
    name: "Félix",
    appearance: { hue: 275, pattern: "stripes" },
  });
  expect(file.header.nascent).toBeUndefined();
  expect(file.body).toContain("lire ses papiers");

  const talk = await server.browser.get(
    `/api/threads/${born.threadId}/messages`,
  );
  const { messages } = threadStateSchema.parse(await talk.json());
  expect(messages.map((entry) => entry.bodyMd)).toEqual([
    expect.stringContaining("Envoie-moi un premier papier"),
  ]);
  expect(calls).toBe(0);
});

test("a taken or unwritable name still gets a handle of its own", async () => {
  const space = await ownSpace();
  const handles = [];
  for (const name of ["Félix", "felix", "猫"]) {
    const response = await adopt(space, name, "talk");
    const { agentId } = birthResponseSchema.parse(await response.json());
    handles.push(
      server.db.select().from(agent).where(eq(agent.id, agentId)).get()?.handle,
    );
  }
  expect(handles).toEqual(["felix", "felix2", "chat"]);
});

test("one adopts at home only, never in a shared workspace", async () => {
  const response = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  const { id } = workspaceSchema.parse(await response.json());
  addProvider(id);
  expect((await adopt(id, "Moka")).status).toBe(404);
});
