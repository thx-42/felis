// An artifact is made on its own page, apart from the private chat (D-241).

import { existsSync } from "node:fs";
import {
  artifactListSchema,
  createAgentResponseSchema,
  dmResponseSchema,
  dmsSchema,
  messagesSchema,
  sessionsSchema,
  threadProjectSchema,
  threadSchema,
  uploadsSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { agentReaches } from "../artifacts/access.ts";
import { uploadPath } from "../chat/uploads.ts";
import { upload } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function asked() {
  const model = sequenceModel([{ text: "Pour combien de personnes ?" }]).model;
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws, agentId } = await workspaceWithMoka(server);
  const { browser } = server;
  const read = async (path: string) => (await browser.get(path)).json();
  const opened = await browser.post(`/api/agents/${agentId}/artifact-threads`, {
    title: "Une liste de courses",
  });
  expect(opened.status).toBe(201);
  const { id } = threadSchema.parse(await opened.json());
  const list = async () =>
    artifactListSchema.parse(await read(`/api/workspaces/${ws}/artifacts`));
  // Nothing said in it yet: not something to come back to.
  expect((await list()).making).toEqual([]);
  await browser.post(`/api/threads/${id}/messages`, {
    bodyMd: "Une liste de courses",
  });
  await server.runs.idle();
  return { ws, agentId, id, read, list };
}

test("what is asked for waits on the artifacts page, not among the messages", async () => {
  const { ws, agentId, id, read, list } = await asked();
  expect(await list()).toMatchObject({
    artifacts: [],
    making: [{ threadId: id, title: "Une liste de courses", working: false }],
  });
  const dms = dmsSchema.parse(await read("/api/dms")).dms;
  const dm = dms.find((entry) => entry.agentId === agentId);
  expect(dm?.threads.map((entry) => entry.main)).toEqual([true]);
  // The agent's answer there is not an unread private message either.
  expect(dm?.unread).toBe(0);
  const { sessions } = sessionsSchema.parse(
    await read(`/api/workspaces/${ws}/sessions?`),
  );
  expect(sessions.map((entry) => entry.threadId)).not.toContain(id);
  // The address a notification gives leads to the page.
  const place = await read(`/api/threads/${id}/project`);
  expect(threadProjectSchema.parse(place)).toEqual({
    projectId: null,
    forArtifact: true,
    artifact: null,
    workflowId: null,
  });
});

test("the conversation goes with the last artifact made in it, a private chat stays", async () => {
  const { agentId, id, read, list } = await asked();
  const { browser } = server;
  const dm = dmResponseSchema.parse(
    await (await browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const design = { title: "Affiche", format: "square" };
  for (const threadId of [id, id, dm.threadId]) {
    const made = await browser.post(`/api/threads/${threadId}/designs`, design);
    expect(made.status).toBe(201);
  }
  const removeOneIn = async (threadId: string) => {
    const found = (await list()).artifacts.find(
      (entry) => entry.threadId === threadId,
    );
    const gone = await browser.get(`/api/artifacts/${found?.id}`, {
      method: "DELETE",
    });
    expect(gone.status).toBe(204);
  };
  await removeOneIn(id);
  expect((await list()).making).toHaveLength(1);
  await removeOneIn(id);
  expect((await list()).making).toEqual([]);
  expect((await browser.get(`/api/threads/${id}/messages`)).status).toBe(404);
  await removeOneIn(dm.threadId);
  expect(await read(`/api/threads/${dm.threadId}/messages`)).toMatchObject({
    messages: [],
  });
});

test("one's own agent makes an artifact in the space it was asked from", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Oui." }]).model,
  });
  const { ws } = await workspaceWithMoka(server);
  const { browser } = server;
  const read = async (path: string) => (await browser.get(path)).json();
  const born = await browser.post(`/api/workspaces/${ws}/agents`, {
    personal: true,
    handle: "nestor",
    name: "Nestor",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Nestor.",
  });
  const agentId = createAgentResponseSchema.parse(await born.json()).id;
  const own = workspaceSchema.parse(
    await (await browser.post("/api/me/space", {})).json(),
  );
  const opened = await browser.post(`/api/agents/${agentId}/artifact-threads`, {
    title: "Budget",
    workspaceId: own.id,
  });
  const { id } = threadSchema.parse(await opened.json());
  await browser.post(`/api/threads/${id}/designs`, {
    title: "Budget",
    format: "square",
  });
  const listed = async (space: string) =>
    artifactListSchema.parse(await read(`/api/workspaces/${space}/artifacts`));
  expect((await listed(own.id)).artifacts).toMatchObject([{ threadId: id }]);
  expect((await listed(ws)).artifacts).toEqual([]);
});

/** The human's message asked again, rewritten: where it goes on. */
async function rewritten(id: string, read: (path: string) => Promise<unknown>) {
  const { messages } = messagesSchema.parse(
    await read(`/api/threads/${id}/messages`),
  );
  const forked = await server.browser.post(
    `/api/messages/${messages[0]?.id}/fork`,
    { bodyMd: "Une liste de courses partagée" },
  );
  expect(forked.status).toBe(201);
  await server.runs.idle();
  return threadSchema.parse(await forked.json()).id;
}

test("a message rewritten takes the artifact along, and both go together", async () => {
  const { ws, id, read, list } = await asked();
  const { browser, db } = server;
  const design = { title: "Affiche", format: "square" };
  await browser.post(`/api/threads/${id}/designs`, design);
  const later = await rewritten(id, read);

  const { artifacts, making } = await list();
  // The conversation opened for it is its own.
  expect(artifacts.map((entry) => entry.chatThreadId)).toEqual([later]);
  expect(making.map((entry) => entry.threadId)).toEqual([later]);
  expect(artifacts.map((entry) => entry.threadId)).toEqual([later]);
  const [made] = artifacts;
  if (!made) throw new Error("The artifact is gone");
  expect(agentReaches(db, made, { workspaceId: ws, threadId: later })).toBe(
    true,
  );
  // Erased by its address alone, the first part would be missing to the rest.
  await browser.get(`/api/threads/${id}`, { method: "DELETE" });
  expect((await browser.get(`/api/threads/${id}/messages`)).status).toBe(200);

  await browser.get(`/api/artifacts/${made.id}`, { method: "DELETE" });
  expect((await list()).making).toEqual([]);
  for (const gone of [id, later]) {
    const answer = await browser.get(`/api/threads/${gone}/messages`);
    expect(answer.status).toBe(404);
  }
});

test("a file sent there is erased with the conversation", async () => {
  const { ws, id, read } = await asked();
  const { browser, db, dataDir } = server;
  const sent = await browser.get(`/api/threads/${id}/files`, {
    method: "POST",
    headers: { "content-type": "text/plain", "x-file-name": "prive.txt" },
    body: "secret",
  });
  expect(sent.status).toBe(201);
  const row = db.select().from(upload).get();
  if (!row) throw new Error("No file kept");
  expect(existsSync(uploadPath(dataDir, row))).toBe(true);

  await browser.get(`/api/threads/${id}`, { method: "DELETE" });
  const listed = await read(`/api/workspaces/${ws}/files`);
  expect(uploadsSchema.parse(listed).files).toEqual([]);
  expect(existsSync(uploadPath(dataDir, row))).toBe(false);
});
