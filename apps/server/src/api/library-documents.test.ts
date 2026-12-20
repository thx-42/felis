// Library files: read, noted and found again by their text, notes and summary.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  dmResponseSchema,
  documentDetailSchema,
  documentListSchema,
  workspaceSchema,
} from "@felis/shared";
import type { MockLanguageModelV4 } from "ai/test";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, expect, test } from "vitest";
import { activityEntry } from "../db/schema.ts";
import { closeOcr } from "../documents/ocr.ts";
import { idle } from "../documents/reading-queue.ts";
import { AppError } from "../errors.ts";
import { searchDocuments } from "../library/document-store.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";
import {
  fixtures,
  pathQuery,
  type Reading,
  readingModel,
  upload,
} from "./testing-documents.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
const noteReading: Reading = {
  type: "Note",
  date: null,
  summary: "Un fichier texte.",
  data: [],
  parties: [],
};
afterEach(async () => {
  await idle();
  await server.cleanup();
});
afterAll(async () => {
  await closeOcr();
});

async function setUp(reply: Reading) {
  let current = readingModel(reply);
  server = await createSignedInApp({ modelFactory: () => current });
  const { ws, agentId } = await workspaceWithMoka(server);
  const base = `/api/workspaces/${ws}/library`;
  return {
    ws,
    agentId,
    base,
    upload: (name: string, type: string, bytes: Uint8Array) =>
      upload(server.browser, base, name, type, bytes),
    setModel: (model: MockLanguageModelV4) => {
      current = model;
    },
  };
}
test("a PDF is read, summed up by the agent and found by page 2", async () => {
  const reply: Reading = {
    type: "Contrat",
    date: "2026-03-02",
    summary: "Un contrat de garantie pour la chaudière.",
    data: [{ key: "Garantie", value: "Deux ans", where: "p. 2" }],
    parties: [],
  };
  const { base, upload: send } = await setUp(reply);
  const bytes = await readFile(join(fixtures, "two-pages.pdf"));
  const response = await send("two-pages.pdf", "application/pdf", bytes);
  expect(response.status).toBe(201);
  const added = documentDetailSchema.parse(await response.json());
  expect(added).toMatchObject({
    path: "documents/two-pages.pdf",
    name: "two-pages.pdf",
    status: "pending",
    type: null,
    summary: null,
    data: [],
  });
  await idle();
  const detail = documentDetailSchema.parse(
    await (
      await server.browser.get(`${base}/documents/one?${pathQuery(added.path)}`)
    ).json(),
  );
  expect(detail).toMatchObject({
    status: "read",
    read: "pdf-text",
    pages: 2,
    type: "Contrat",
    date: "2026-03-02",
    summary: reply.summary,
    data: reply.data,
  });
  expect(detail.text).toContain("guarantee piece 2");
  const found = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents?q=guarantee`)).json(),
  );
  expect(found.documents).toHaveLength(1);
  expect(found.documents[0]).toMatchObject({
    path: "documents/two-pages.pdf",
    hit: { where: "text" },
  });
  expect(found.documents[0]?.hit?.snippet).toContain("guarantee");
  const notes = await (await server.browser.get(`${base}/notes`)).json();
  expect(JSON.stringify(notes)).not.toContain("two-pages.pdf");
  const rawResponse = await server.browser.get(
    `${base}/documents/file?${pathQuery(added.path)}`,
  );
  expect(rawResponse.headers.get("content-type")).toContain("application/pdf");
  expect(rawResponse.headers.get("content-disposition")).toContain("inline");
  expect(await rawResponse.text()).toContain("guarantee piece 2");
});
test("an image is read by OCR and found by its text and a note", async () => {
  const reply: Reading = {
    type: "Reçu",
    date: "2026-03-03",
    summary: "Un ticket de caisse.",
    data: [],
    parties: [],
  };
  const { base, upload: send } = await setUp(reply);
  const bytes = await readFile(join(fixtures, "receipt.png"));
  const response = await send("receipt.png", "image/png", bytes);
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  const detail = documentDetailSchema.parse(
    await (
      await server.browser.get(`${base}/documents/one?${pathQuery(added.path)}`)
    ).json(),
  );
  expect(detail).toMatchObject({ status: "read", read: "ocr", pages: 1 });
  expect(detail.text).toContain("TOTAL");
  const foundTotal = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents?q=TOTAL`)).json(),
  );
  expect(foundTotal.documents[0]).toMatchObject({
    path: "documents/receipt.png",
    hit: { where: "text" },
  });
  const noted = documentDetailSchema.parse(
    await (
      await server.browser.get(
        `${base}/documents/notes?${pathQuery("documents/receipt.png")}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ body: "Le technicien s’appelle Karim." }),
        },
      )
    ).json(),
  );
  expect(noted.notes).toEqual([
    expect.objectContaining({
      body: "Le technicien s’appelle Karim.",
      by: "teo",
    }),
  ]);
  expect(noted.noteCount).toBe(1);
  const foundNote = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents?q=Karim`)).json(),
  );
  expect(foundNote.documents[0]).toMatchObject({
    path: "documents/receipt.png",
    hit: { where: "notes" },
  });
}, 30_000);
test("an agent searches files, reads one and adds a signed note in the log", async () => {
  const reply: Reading = {
    type: "Contrat",
    date: "2026-03-02",
    summary: "Un contrat de garantie pour la chaudière.",
    data: [{ key: "Garantie", value: "Deux ans", where: "p. 2" }],
    parties: [],
  };
  const { agentId, base, setModel, upload: send } = await setUp(reply);
  const bytes = await readFile(join(fixtures, "two-pages.pdf"));
  await send("two-pages.pdf", "application/pdf", bytes);
  await idle();
  const script = sequenceModel([
    { tool: { name: "search_library", input: { query: "guarantee" } } },
    {
      tool: {
        name: "document_read",
        input: { path: "documents/two-pages.pdf", page: 1 },
      },
    },
    {
      tool: {
        name: "document_note",
        input: {
          path: "documents/two-pages.pdf",
          body: "Le plombier s’appelle Karim.",
        },
      },
    },
    { text: "C’est noté." },
  ]);
  setModel(script.model);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
    bodyMd: "Cherche la garantie et note le plombier.",
  });
  await server.runs.idle();
  const prompts = script.prompts.join("\n");
  expect(prompts).toContain("documents/two-pages.pdf");
  expect(prompts).toContain("Deux ans");
  const detail = documentDetailSchema.parse(
    await (
      await server.browser.get(
        `${base}/documents/one?${pathQuery("documents/two-pages.pdf")}`,
      )
    ).json(),
  );
  expect(detail.notes).toEqual([
    expect.objectContaining({
      body: "Le plombier s’appelle Karim.",
      by: "moka",
    }),
  ]);
  const found = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents?q=plombier`)).json(),
  );
  expect(found.documents[0]).toMatchObject({
    path: "documents/two-pages.pdf",
    hit: { where: "notes" },
  });
  const logged = server.db
    .select()
    .from(activityEntry)
    .where(eq(activityEntry.objectId, "documents/two-pages.pdf"))
    .all();
  expect(logged.some((entry) => entry.summaryKey === "noteWritten")).toBe(true);
});
test("a page sent as a file never runs in felis' origin", async () => {
  const { base, upload: send } = await setUp(noteReading);
  const page = documentDetailSchema.parse(
    await (
      await send(
        "page.html",
        "text/html",
        new TextEncoder().encode("<script>alert(1)</script>"),
      )
    ).json(),
  );
  await idle();
  const raw = await server.browser.get(
    `${base}/documents/file?${pathQuery(page.path)}`,
  );
  expect(raw.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(raw.headers.get("content-security-policy")).toContain("sandbox");
});
test("a file of another workspace is never found and escaping paths are refused", async () => {
  const { base, ws, upload: send } = await setUp(noteReading);
  await send(
    "secret.txt",
    "text/plain",
    new TextEncoder().encode("mot unique zébulon secret"),
  );
  await idle();
  const otherId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Autre",
        icon: "A",
        locale: "fr",
        timezone: "UTC",
      })
    ).json(),
  ).id;
  const otherBase = `/api/workspaces/${otherId}/library`;
  const otherList = documentListSchema.parse(
    await (await server.browser.get(`${otherBase}/documents?q=zebulon`)).json(),
  );
  expect(otherList.documents).toEqual([]);
  expect(searchDocuments(server.db, otherId, "zebulon")).toEqual([]);
  const mine = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents?q=zebulon`)).json(),
  );
  expect(mine.documents).toHaveLength(1);
  for (const query of ["../secret", "documents/../secret"]) {
    const one = await server.browser.get(
      `${base}/documents/one?${pathQuery(query)}`,
    );
    expect(one.status).toBe(400);
    const file = await server.browser.get(
      `${base}/documents/file?${pathQuery(query)}`,
    );
    expect(file.status).toBe(400);
  }
  await expect(
    import("../library/document-store.ts").then(({ readDocument }) =>
      readDocument({ db: server.db, dataDir: server.dataDir }, ws, "../secret"),
    ),
  ).rejects.toBeInstanceOf(AppError);
});
