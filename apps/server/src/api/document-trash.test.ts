// A deleted file goes to the trash with what felis drew from it, and comes back.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  documentListSchema,
  documentRemovalSchema,
  documentTrashSchema,
  followUpSchema,
  removedDocumentSchema,
  restoredDocumentSchema,
  z,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { cardFact, plannedEvent } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { libraryRoot } from "../library/note-file.ts";
import { sweepDocumentTrash } from "../library/trash-folder.ts";
import { send } from "./people-testing.ts";
import { pathQuery } from "./testing-documents.ts";
import {
  invoice,
  party,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

let scene: ReaderScene;

afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

const due = {
  title: "Payer la facture",
  due: "2099-01-15",
  dueConfidence: 95,
  replyTo: null,
  replyConfidence: 0,
  // Asked about: shown however far its date is.
  question: "Tu payes par prélèvement ?",
};

async function withFile(name = "facture.txt") {
  scene = await readerScene();
  scene.setReply(
    invoice(
      [
        party("Alice Exemple", "person", [
          { key: "IBAN", value: "FR76 0000", where: "header" },
        ]),
      ],
      "2026-12-10",
      due,
    ),
  );
  const response = await scene.upload(scene.server.browser, name, "Alice");
  expect(response.status).toBe(201);
  await idle();
  return `documents/${name}`;
}

const listed = async (query = "") => {
  const response = await scene.server.browser.get(
    `${scene.base}/documents${query}`,
  );
  return documentListSchema.parse(await response.json()).documents;
};

const inTrash = async () => {
  const response = await scene.server.browser.get(
    `${scene.base}/documents/trash`,
  );
  return documentTrashSchema.parse(await response.json()).items;
};

const facts = () => scene.server.db.select().from(cardFact).all();
const events = () => scene.server.db.select().from(plannedEvent).all();

async function remove(path: string, reminders = false) {
  const response = await send(
    scene.server.browser,
    `${scene.base}/documents/one?${pathQuery(path)}&reminders=${reminders ? 1 : 0}`,
    "DELETE",
  );
  expect(response.status).toBe(200);
  return removedDocumentSchema.parse(await response.json()).trashId;
}

async function acceptReminder() {
  const list = z
    .array(followUpSchema)
    .parse(
      await (
        await scene.server.browser.get(`/api/workspaces/${scene.ws}/follow-ups`)
      ).json(),
    );
  const response = await send(
    scene.server.browser,
    `/api/follow-ups/${list[0]?.id}/decide`,
    "POST",
    { calendar: true, reminder: false, mail: false },
  );
  expect(response.status).toBe(200);
}

test("deleting takes the file, its facts and its reminder; restoring brings them back", async () => {
  const path = await withFile();
  await acceptReminder();
  const preview = documentRemovalSchema.parse(
    await (
      await scene.server.browser.get(
        `${scene.base}/documents/removal?${pathQuery(path)}`,
      )
    ).json(),
  );
  expect(preview).toMatchObject({
    allowed: true,
    facts: [{ card: "Alice Exemple", key: "IBAN" }],
    reminders: [{ title: "Payer la facture" }],
  });

  const trashId = await remove(path, true);
  expect(await listed()).toEqual([]);
  expect(await listed("?q=Alice")).toEqual([]);
  expect(facts()).toEqual([]);
  expect(events()).toEqual([]);
  const file = await scene.server.browser.get(
    `${scene.base}/documents/file?${pathQuery(path)}`,
  );
  expect(file.status).toBe(404);
  expect(await inTrash()).toMatchObject([{ id: trashId, name: "facture.txt" }]);

  const restored = await send(
    scene.server.browser,
    `${scene.base}/documents/trash/${trashId}/restore`,
    "POST",
  );
  expect(restoredDocumentSchema.parse(await restored.json()).path).toBe(path);
  await idle();
  expect((await listed()).map((doc) => doc.path)).toEqual([path]);
  expect(facts().map((fact) => fact.value)).toEqual(["FR76 0000"]);
  expect(events().map((event) => event.title)).toEqual(["Payer la facture"]);
  expect(await inTrash()).toEqual([]);
});

test("a fact a person confirmed and a reminder left ticked off stay", async () => {
  const path = await withFile();
  await acceptReminder();
  const [fact] = facts();
  if (!fact) throw new Error("expected a fact");
  scene.server.db.run(
    `UPDATE card_fact SET human_review = 1 WHERE id = '${fact.id}'`,
  );
  await remove(path, false);
  expect(facts()).toHaveLength(1);
  expect(events()).toHaveLength(1);
});

test("a member neither deletes nor sees in the trash what someone else added", async () => {
  const path = await withFile();
  const url = `${scene.base}/documents/one?${pathQuery(path)}`;
  const refused = await send(scene.leaBrowser, url, "DELETE");
  expect(refused.status).toBe(403);
  expect(await listed()).toHaveLength(1);

  const trashId = await remove(path);
  const hers = await scene.leaBrowser.get(`${scene.base}/documents/trash`);
  expect(documentTrashSchema.parse(await hers.json()).items).toEqual([]);
  const purge = await send(
    scene.leaBrowser,
    `${scene.base}/documents/trash/${trashId}`,
    "DELETE",
  );
  expect(purge.status).toBe(403);
  expect(await inTrash()).toHaveLength(1);
});

test("a file is erased for good on request, or after thirty days", async () => {
  const first = await withFile();
  const trashId = await remove(first);
  const purged = await send(
    scene.server.browser,
    `${scene.base}/documents/trash/${trashId}`,
    "DELETE",
  );
  expect(purged.status).toBe(204);
  const folder = join(
    libraryRoot(scene.server.dataDir, scene.ws),
    ".documents-trash",
  );
  expect(await readdir(folder)).toEqual([]);

  await scene.upload(scene.server.browser, "autre.txt", "Bob");
  await idle();
  await remove("documents/autre.txt");
  await sweepDocumentTrash(scene.server.dataDir);
  expect(await inTrash()).toHaveLength(1);
  await sweepDocumentTrash(scene.server.dataDir, Date.now() + 31 * 86_400_000);
  expect(await inTrash()).toEqual([]);
});

test("a file deleted while it is read leaves nothing behind", async () => {
  const path = await withFile();
  await scene.upload(scene.server.browser, "autre.txt", "Bob");
  await remove("documents/autre.txt");
  await idle();
  expect((await listed()).map((doc) => doc.path)).toEqual([path]);
  expect(facts()).toHaveLength(1);
});

test("emptying the notes' trash keeps the deleted files", async () => {
  const trashId = await remove(await withFile());
  const notes = await scene.server.browser.get(`${scene.base}/trash`);
  expect(await notes.json()).toEqual({ notes: [] });
  await send(scene.server.browser, `${scene.base}/trash`, "DELETE");
  expect(await inTrash()).toMatchObject([{ id: trashId }]);
});
