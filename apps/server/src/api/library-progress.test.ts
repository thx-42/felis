import {
  createAgentResponseSchema,
  documentDetailSchema,
  documentListSchema,
  workspaceSchema,
} from "@felis/shared";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, afterEach, expect, test } from "vitest";
import { closeOcr } from "../documents/ocr.ts";
import { idle } from "../documents/reading-queue.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";
import {
  pathQuery,
  type Reading,
  readingModel,
  upload,
} from "./testing-documents.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
const reading: Reading = {
  type: "Note",
  date: null,
  summary: "Une liste de courses.",
  data: [],
  parties: [],
  followUp: null,
};
const text = (value: string) => new TextEncoder().encode(value);
afterEach(async () => {
  await idle();
  await server.cleanup();
});
afterAll(closeOcr);

async function setUp() {
  let current: MockLanguageModelV4 = readingModel(reading);
  server = await createSignedInApp({ modelFactory: () => current });
  const { ws } = await workspaceWithMoka(server);
  const base = `/api/workspaces/${ws}/library`;
  const detail = async (path: string) =>
    documentDetailSchema.parse(
      await (
        await server.browser.get(`${base}/documents/one?${pathQuery(path)}`)
      ).json(),
    );
  const retry = (path: string) =>
    server.browser.get(`${base}/documents/retry?${pathQuery(path)}`, {
      method: "POST",
    });
  return {
    base,
    detail,
    retry,
    send: (name: string, type: string, bytes: Uint8Array) =>
      upload(server.browser, base, name, type, bytes),
    setModel: (model: MockLanguageModelV4) => {
      current = model;
    },
  };
}

test("a file the agent could not read keeps its text, then is read again on request, like a read one", async () => {
  const { base, detail, retry, send, setModel } = await setUp();
  setModel(
    new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("provider down");
      },
    }),
  );
  expect(
    (await send("courses.txt", "text/plain", text("Pain, lait"))).status,
  ).toBe(201);
  await idle();
  const stopped = await detail("documents/courses.txt");
  expect(stopped).toMatchObject({ stage: "textOnly", problem: "agentFailed" });
  const hits = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents?q=courses`)).json(),
  );
  expect(hits.documents[0]).toMatchObject({
    stage: "textOnly",
    problem: "agentFailed",
  });
  setModel(readingModel(reading));
  expect((await retry("documents/courses.txt")).status).toBe(202);
  await idle();
  expect(await detail("documents/courses.txt")).toMatchObject({
    stage: "done",
    problem: null,
    summary: "Une liste de courses.",
  });
  expect((await retry("documents/courses.txt")).status).toBe(202);
  expect((await retry("documents/courses.txt")).status).toBe(400);
});

test("a damaged file is listed as failed, files waiting show their place", async () => {
  const { base, send, setModel } = await setUp();
  // Every reader is busy until the list was looked at.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const model = readingModel(reading);
  const answer = model.doGenerate;
  model.doGenerate = async (options) => {
    await held;
    return answer(options);
  };
  setModel(model);
  await send(
    "broken.pdf",
    "application/pdf",
    text("%PDF-1.7\nnot really a pdf"),
  );
  for (const name of ["a", "c", "d", "e", "f", "g", "h", "i", "j", "k", "b"])
    await send(`${name}.txt`, "text/plain", text(`Texte ${name}`));
  const waiting = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents`)).json(),
  );
  const second = waiting.documents.find((doc) => doc.name === "b.txt");
  expect(second?.stage).toBe("queued");
  expect(second?.position).toBe(1);
  release();
  await idle();
  const after = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents`)).json(),
  );
  const byName = new Map(after.documents.map((doc) => [doc.name, doc]));
  expect(byName.get("broken.pdf")).toMatchObject({
    stage: "failed",
    problem: "damaged",
    position: null,
  });
  expect(byName.get("b.txt")).toMatchObject({ stage: "done", position: null });
});

test("a workspace without its own agent has its files read by a member's personal agent", async () => {
  server = await createSignedInApp({
    modelFactory: () => readingModel(reading),
  });
  const { ws: home } = await workspaceWithMoka(server);
  const created = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  createAgentResponseSchema.parse(await created.json());
  const office = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Bureau",
        icon: "B",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const base = `/api/workspaces/${office}/library`;
  await upload(server.browser, base, "courses.txt", "text/plain", text("Pain"));
  await idle();
  const read = documentDetailSchema.parse(
    await (
      await server.browser.get(
        `${base}/documents/one?${pathQuery("documents/courses.txt")}`,
      )
    ).json(),
  );
  expect(read).toMatchObject({
    stage: "done",
    summary: "Une liste de courses.",
    classifiedBy: "Pixel",
  });
});
