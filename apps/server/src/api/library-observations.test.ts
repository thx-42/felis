// Observations from document readings retire on re-read unless corroborated or human-reviewed.
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { documentText } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import {
  applyDocumentReading,
  markDocumentFailed,
} from "../library/document-reading-store.ts";
import { detailOf, send } from "./people-testing.ts";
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

test("re-reading a document retires disappeared auto facts unless corroborated", async () => {
  scene = await readerScene();
  const { server, ws, humanId, cardsBase, setReply, upload } = scene;
  const alice = {
    ...party("Alice Exemple", "person"),
    data: [
      { key: "Phone", value: "0600000001", where: "header", confidence: 90 },
      { key: "City", value: "Lyon", where: "header", confidence: 90 },
    ],
  };
  setReply(invoice([alice]));
  const firstRes = await upload(
    server.browser,
    "first.txt",
    "Alice Exemple 0600000001 Lyon",
  );
  const { path: firstPath } = (await firstRes.json()) as { path: string };
  await idle();

  const second = {
    ...party("Alice Exemple", "person"),
    data: [{ key: "City", value: "Lyon", where: "body", confidence: 90 }],
  };
  setReply(invoice([second]));
  const secondRes = await upload(
    server.browser,
    "second.txt",
    "Alice Exemple Lyon",
  );
  const { path: secondPath } = (await secondRes.json()) as { path: string };
  await idle();

  const [card] = await allCards(server, cardsBase);
  if (!card) throw new Error("expected card");
  const before = await detailOf(server, `${cardsBase}/${card.id}`);
  expect(before.facts.map((f) => f.key).sort()).toEqual(["City", "Phone"]);

  // Re-read first.txt without Phone or City: Phone retires, City stays corroborated by second.txt.
  const empty = {
    name: "Alice Exemple",
    kind: "person" as const,
    role: "other" as const,
    about: null,
    data: [],
  };
  await applyDocumentReading(
    { db: server.db, dataDir: server.dataDir },
    ws,
    firstPath,
    {
      type: "Facture",
      date: "2026-11-03",
      summary: "Une facture fournisseur.",
      data: [],
      followUp: null,
      parties: [empty],
      title: "Facture",
      events: [],
      relations: [],
      readerMemberId: humanId,
      masker: { mask: (value: string) => value },
      text: "Alice Exemple",
    },
  );
  const after = await detailOf(server, `${cardsBase}/${card.id}`);
  expect(after.facts).toHaveLength(1);
  expect(after.facts[0]?.key).toBe("City");
  expect(after.facts[0]?.sourceDocPath).toBe(secondPath);
});

test("human-confirmed facts survive re-read and failed re-reads keep last valid text", async () => {
  scene = await readerScene();
  const { server, ws, humanId, cardsBase, setReply, upload } = scene;
  const benoit = {
    ...party("Benoit Exemple", "person"),
    data: [
      { key: "Phone", value: "0600000002", where: "header", confidence: 50 },
    ],
  };
  setReply(invoice([benoit]));
  const docRes = await upload(
    server.browser,
    "memo.txt",
    "Benoit Exemple 0600000002",
  );
  const { path: docPath } = (await docRes.json()) as { path: string };
  await idle();
  const [card] = await allCards(server, cardsBase);
  if (!card) throw new Error("expected card");
  const factId = (await detailOf(server, `${cardsBase}/${card.id}`)).facts[0]
    ?.id;
  if (!factId) throw new Error("expected fact");

  const confirm = await send(
    server.browser,
    `${cardsBase}/${card.id}/facts/${factId}/confirm`,
    "POST",
  );
  expect(confirm.status).toBe(204);

  const deps = { db: server.db, dataDir: server.dataDir };
  const empty = {
    name: "Benoit Exemple",
    kind: "person" as const,
    role: "other" as const,
    about: null,
    data: [],
  };
  await applyDocumentReading(deps, ws, docPath, {
    type: "Facture",
    date: "2026-11-03",
    summary: "Une facture fournisseur.",
    data: [],
    followUp: null,
    parties: [empty],
    title: "Facture",
    events: [],
    relations: [],
    readerMemberId: humanId,
    masker: { mask: (value: string) => value },
    text: "Benoit Exemple",
  });
  expect(
    (await detailOf(server, `${cardsBase}/${card.id}`)).facts.map((f) => f.key),
  ).toEqual(["Phone"]);

  await markDocumentFailed(deps, ws, docPath, "damaged");
  const row = server.db
    .select()
    .from(documentText)
    .where(eq(documentText.path, docPath))
    .get();
  expect(row?.stage).toBe("failed");
  expect(row?.text).toBeTruthy();
});
