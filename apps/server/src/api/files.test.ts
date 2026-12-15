// Files sent in a thread, named with #, and skills imposed with $ (T11).
import {
  createAgentResponseSchema,
  uploadSchema,
  uploadsSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { createArtifact } from "../artifacts/artifact-store.ts";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setUp() {
  let script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  const ws = workspaceSchema.parse(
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
      workspaceId: ws,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(ws, "key", "sk-secret"),
    })
    .run();
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        handle: "moka",
        name: "Moka",
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Moka.",
      })
    ).json(),
  );
  await server.runs.idle();
  script = sequenceModel([{ text: "Lu." }]);
  return { ws, threadId: created.threadId ?? "", script };
}

function send(threadId: string, name: string, type: string, body: string) {
  return server.browser.get(`/api/threads/${threadId}/files`, {
    method: "POST",
    headers: { "content-type": type, "x-file-name": encodeURIComponent(name) },
    body,
  });
}

test("a file named by # and a skill forced by $ reach the agent", async () => {
  const { ws, threadId, script } = await setUp();
  const sent = uploadSchema.parse(
    await (
      await send(threadId, "courses.csv", "text/csv", "pain;2\nlait;1")
    ).json(),
  );
  expect(sent).toMatchObject({ name: "courses.csv", mediaType: "text/csv" });
  await server.browser.get(`/api/workspaces/${ws}/skills/tri`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      description: "Trier",
      body: "Trie par ordre alphabétique.",
    }),
  });
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Range #courses.csv avec $tri",
    mentions: { files: [sent.id], skills: ["tri"] },
  });
  await server.runs.idle();
  const prompt = script.prompts.at(-1) ?? "";
  expect(prompt).toContain("pain;2\\nlait;1");
  expect(prompt).toContain("Trie par ordre alphabétique.");

  const listed = uploadsSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${ws}/files?q=cour`)
    ).json(),
  );
  expect(listed.files.map((f) => f.id)).toEqual([sent.id]);
  const read = await server.browser.get(`/api/files/${sent.id}`);
  expect(await read.text()).toBe("pain;2\nlait;1");
  expect(read.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(read.headers.get("content-security-policy")).toBe(
    "sandbox; default-src 'none'",
  );
});

test("a file name with malformed percent encoding is refused", async () => {
  const { threadId } = await setUp();
  const response = await server.browser.get(`/api/threads/${threadId}/files`, {
    method: "POST",
    headers: { "content-type": "text/plain", "x-file-name": "%E0%A4%A" },
    body: "x",
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
});

test("a library note named in the message reaches the agent, and a missing one says so", async () => {
  const { ws, threadId, script } = await setUp();
  await server.browser.get(
    `/api/workspaces/${ws}/library/note?path=${encodeURIComponent("Charte kumo.md")}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "Vert profond, jamais de noir pur." }),
    },
  );
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Applique la charte.",
    mentions: { notes: ["Charte kumo.md", "Absente.md"] },
  });
  await server.runs.idle();
  const prompt = script.prompts.at(-1) ?? "";
  expect(prompt).toContain("Vert profond, jamais de noir pur.");
  expect(prompt).toContain("Absente.md");
  expect(prompt).toContain("introuvable");
});

test("a binary is recognised by its bytes, and an unknown file is refused", async () => {
  const { threadId } = await setUp();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAfbLI3wAAAABJRU5ErkJggg==",
    "base64",
  );
  const sent = uploadSchema.parse(
    await (
      await server.browser.get(`/api/threads/${threadId}/files`, {
        method: "POST",
        headers: { "content-type": "text/plain", "x-file-name": "photo.txt" },
        body: png,
      })
    ).json(),
  );
  expect(sent.mediaType).toBe("image/png");
  const refused = await server.browser.post(
    `/api/threads/${threadId}/messages`,
    {
      bodyMd: "#rien",
      mentions: { files: ["inconnu"] },
    },
  );
  expect(refused.status).toBe(422);
});

test("an artifact named by # reaches the agent with its slug and files", async () => {
  const { ws, threadId, script } = await setUp();
  const shown = createArtifact(server.db, {
    workspaceId: ws,
    kind: "app",
    title: "Accueil",
    visibility: "workspace",
    authorMemberId: null,
    threadId: null,
    ownerUserId: null,
    files: [
      {
        path: "index.html",
        content:
          "<!DOCTYPE html><html><head><title>Accueil</title></head><body><h1>Bienvenue chez Moka</h1></body></html>",
      },
    ],
  });
  const refused = await server.browser.post(
    `/api/threads/${threadId}/messages`,
    { bodyMd: "Vois #Autre", mentions: { artifacts: ["missing"] } },
  );
  expect(refused.status).toBe(422);
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Change le titre de #Accueil",
    mentions: { artifacts: [shown.id] },
  });
  await server.runs.idle();
  const prompt = script.prompts.at(-1) ?? "";
  expect(prompt).toContain(shown.slug);
  expect(prompt).toContain("Bienvenue chez Moka");
});
