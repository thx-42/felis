// A new file is classified at once; and what reading one never does by itself.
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

test("a new file is read by itself, its text and then its kind", async () => {
  await setup();
  await addFile("a.txt");
  expect(await statuses("?q=facture")).toEqual(["read"]);
  expect(await companies()).toHaveLength(1);
  expect((await state()).waiting).toBe(0);
});

test("a failed classification stays to be asked again, and stops no other file", async () => {
  await setup();
  scene.setReply({ ...invoice([]), type: "" });
  await addFile("a.txt");
  expect(await statuses()).toEqual(["unclassified"]);
  expect((await state()).waiting).toBe(1);

  scene.setReply(invoice([]));
  await addFile("b.txt");
  expect((await state()).waiting).toBe(1);
  await send(scene.server.browser, `${ingestionUrl()}/run`, "POST");
  await idle();
  expect(await statuses()).toEqual(["read", "read"]);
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
