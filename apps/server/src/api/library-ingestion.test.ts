// When a file is classified: at once, five together, or on demand; and what
// reading one never does by itself.
import { documentListSchema, ingestionSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { plannedEvent } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
import {
  allCards,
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

async function setup() {
  scene = await readerScene();
  scene.setReply(invoice([party("Dupont Chauffage", "company")]));
  return scene;
}

const ingestionUrl = () => `${scene.base}/ingestion`;

async function setMode(mode: string, browser = scene.server.browser) {
  return send(browser, ingestionUrl(), "PUT", { mode });
}

async function addFile(name: string) {
  await scene.upload(scene.server.browser, name, `Facture ${name}`);
  await idle();
}

async function statuses(query = "") {
  const response = await scene.server.browser.get(
    `${scene.base}/documents${query}`,
  );
  const { documents } = documentListSchema.parse(await response.json());
  return documents.map((doc) => doc.status);
}

async function state() {
  const response = await scene.server.browser.get(ingestionUrl());
  return ingestionSchema.parse(await response.json());
}

const companies = async () =>
  (await allCards(scene.server, scene.cardsBase)).filter(
    (card) => card.kind === "company",
  );

test("manual mode reads the text at once and classifies on demand", async () => {
  await setup();
  expect((await setMode("manual")).status).toBe(200);
  await addFile("a.txt");
  expect(await statuses()).toEqual(["waiting"]);
  expect(await statuses("?q=facture")).toEqual(["waiting"]);
  expect(await companies()).toHaveLength(0);
  expect((await state()).waiting).toBe(1);

  await send(scene.server.browser, `${ingestionUrl()}/run`, "POST");
  await idle();
  expect(await statuses()).toEqual(["read"]);
  expect(await statuses("?q=facture")).toEqual(["read"]);
  expect(await companies()).toHaveLength(1);
});

test("batch mode classifies when the fifth file arrives", async () => {
  await setup();
  await setMode("batch");
  for (const name of ["1.txt", "2.txt", "3.txt", "4.txt"]) await addFile(name);
  expect(await statuses()).toEqual(Array(4).fill("waiting"));
  await addFile("5.txt");
  expect(await statuses()).toEqual(Array(5).fill("read"));
  expect(await companies()).toHaveLength(1);
});

test("back to automatic, what waited is classified", async () => {
  await setup();
  await setMode("manual");
  await addFile("a.txt");
  await setMode("auto");
  await idle();
  expect(await statuses()).toEqual(["read"]);
});

test("a failed classification stays to be asked again, outside the batch", async () => {
  await setup();
  scene.setReply({ ...invoice([]), type: "" });
  await addFile("a.txt");
  expect(await statuses()).toEqual(["unclassified"]);
  expect((await state()).waiting).toBe(1);
  await setMode("batch");
  for (const name of ["1.txt", "2.txt", "3.txt", "4.txt"]) await addFile(name);
  expect(await statuses()).not.toContain("read");

  scene.setReply(invoice([]));
  await send(scene.server.browser, `${ingestionUrl()}/run`, "POST");
  await idle();
  expect(await statuses()).toEqual(Array(5).fill("read"));
});

test("a member who does not manage the workspace cannot change the mode", async () => {
  await setup();
  expect((await setMode("manual", scene.leaBrowser)).status).toBe(403);
  expect((await state()).mode).toBe("auto");
});

test("reading a file never writes in the agenda by itself", async () => {
  await setup();
  scene.setReply(
    invoice([], "2026-12-10", {
      title: "Payer",
      due: "2099-01-15",
      dueConfidence: 100,
      replyTo: null,
      replyConfidence: 0,
    }),
  );
  await addFile("a.txt");
  const events = scene.server.db
    .select()
    .from(plannedEvent)
    .where(eq(plannedEvent.workspaceId, scene.ws))
    .all();
  expect(events).toEqual([]);
});
