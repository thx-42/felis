import { rm } from "node:fs/promises";
import { join } from "node:path";
import { documentDetailSchema, documentListSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { followUp } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { addDocument } from "../library/document-store.ts";
import { libraryRoot, readNoteContent } from "../library/note-file.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";
import { pathQuery, readingModel, upload } from "./testing-documents.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(async () => {
  await idle();
  await server.cleanup();
});

const invoiceModel = () =>
  readingModel({
    type: "Facture",
    date: "2024-01-02",
    summary: "Une facture d'eau.",
    data: [{ key: "Montant", value: "12,00 €", where: "p. 1" }],
    parties: [{ name: "Eau du Lac", kind: "company", data: [] }],
    followUp: {
      title: "Payer",
      due: "2030-01-01",
      dueConfidence: 90,
      replyTo: null,
      replyConfidence: 0,
    },
  });

test("an identical copy takes the reading without asking the model again", async () => {
  const model = invoiceModel();
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws } = await workspaceWithMoka(server);
  const base = `/api/workspaces/${ws}/library`;
  const bytes = new TextEncoder().encode("Facture Eau du Lac 12,00 € Payer");
  const reads = () =>
    model.doGenerateCalls.filter((call) =>
      JSON.stringify(call.prompt).includes("Facture Eau du Lac"),
    ).length;
  // Both at once: the second waits for the first instead of paying too.
  await Promise.all([
    upload(server.browser, base, "eau.txt", "text/plain", bytes),
    upload(server.browser, base, "copie.txt", "text/plain", bytes),
  ]);
  await idle();
  expect(reads()).toBe(1);
  const { documents } = documentListSchema.parse(
    await (await server.browser.get(`${base}/documents`)).json(),
  );
  const sheets = await Promise.all(
    documents.map(async (document) =>
      documentDetailSchema.parse(
        await (
          await server.browser.get(
            `${base}/documents/one?${pathQuery(document.path)}`,
          )
        ).json(),
      ),
    ),
  );
  expect(sheets).toHaveLength(2);
  for (const sheet of sheets)
    expect(sheet).toMatchObject({
      type: "Facture",
      date: "2024-01-02",
      status: "read",
      parties: [{ name: "Eau du Lac" }],
    });
  expect(server.db.select().from(followUp).all()).toHaveLength(1);
});

test("a copy keeps the card it came with, and outlives its original", async () => {
  const model = invoiceModel();
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws, humanId } = await workspaceWithMoka(server);
  const deps = { db: server.db, dataDir: server.dataDir };
  const add = async (name: string, people: string[]) => {
    const { path } = await addDocument(deps, ws, {
      name,
      mediaType: "text/plain",
      bytes: new TextEncoder().encode("Facture Eau du Lac 12,00 € Payer"),
      source: "conversation",
      addedBy: humanId,
      people,
    });
    await idle();
    return { path, ...(await readNoteContent(server.dataDir, ws, path)) };
  };
  const first = await add("eau.txt", []);
  const kept = await add("recue.txt", ["sender-card"]);
  expect(kept.header.people).toContain("sender-card");
  expect(kept.header.people).toHaveLength(2);
  // Removed by hand: still indexed when the next copy comes.
  for (const path of [first.path, `${first.path}.md`])
    await rm(join(libraryRoot(server.dataDir, ws), path));
  const last = await add("encore.txt", []);
  expect(last.header.type).toBe("Facture");
});
