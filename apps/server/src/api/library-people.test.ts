// Read files link their parties to cards, and people can fix those links.
import { appendFile, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { documentDetailSchema, z } from "@felis/shared";
import { eq, sql } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { activityEntry, documentText } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { ensureDocumentTables } from "../library/document-index.ts";
import { detailOf, send } from "./people-testing.ts";
import {
  allCards,
  docDetail,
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

test("a read invoice creates a provisional card with sourced facts", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  const address = {
    key: "adresse",
    value: "12 rue des Lilas, Lyon",
    where: "p. 1",
  };
  setReply(invoice([party("DUPONT CHAUFFAGE SARL", "company", [address])]));
  const first = await upload(
    server.browser,
    "facture-1.txt",
    "Facture DUPONT CHAUFFAGE SARL, 12 rue des Lilas, Lyon.",
  );
  expect(first.status).toBe(201);
  const added = documentDetailSchema.parse(await first.json());
  await idle();
  const companies = (await allCards(server, cardsBase)).filter(
    (one) => one.kind === "company",
  );
  expect(companies).toHaveLength(1);
  const card = companies[0];
  if (!card) throw new Error("missing card");
  expect(card).toMatchObject({
    name: "DUPONT CHAUFFAGE SARL",
    status: "provisional",
    originDocPath: added.path,
  });
  const detail = await detailOf(server, `${cardsBase}/${card.id}`);
  expect(detail.facts).toEqual([
    expect.objectContaining({
      key: "adresse",
      value: "12 rue des Lilas, Lyon",
      source: "facture-1.txt",
      sourceDocPath: added.path,
      confidence: 80,
      confirmed: false,
      addedByMemberId: null,
    }),
  ]);
  const read = await docDetail(server, base, added.path);
  expect(read.classifiedBy).toBe("Moka");
  expect(read.people).toEqual([
    { cardId: card.id, name: "DUPONT CHAUFFAGE SARL", kind: "company" },
  ]);
  const logs = server.db
    .select()
    .from(activityEntry)
    .where(eq(activityEntry.summaryKey, "documentClassified"))
    .all();
  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({
    kind: "library",
    summaryParams: { name: "facture-1.txt", people: "DUPONT CHAUFFAGE SARL" },
  });
});

test("a second invoice links the same card without doubling facts", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  const address = {
    key: "adresse",
    value: "12 rue des Lilas, Lyon",
    where: "p. 1",
  };
  setReply(invoice([party("DUPONT CHAUFFAGE SARL", "company", [address])]));
  await upload(
    server.browser,
    "facture-1.txt",
    "Facture DUPONT CHAUFFAGE SARL.",
  );
  await idle();
  const card = (await allCards(server, cardsBase)).find(
    (one) => one.name === "DUPONT CHAUFFAGE SARL",
  );
  if (!card) throw new Error("missing card");
  setReply(
    invoice([party("Dupont Chauffage", "company", [address])], "2026-12-01"),
  );
  const second = await upload(
    server.browser,
    "facture-2.txt",
    "Facture Dupont Chauffage, même adresse.",
  );
  const addedSecond = documentDetailSchema.parse(await second.json());
  await idle();
  expect(
    (await allCards(server, cardsBase)).filter((one) => one.kind === "company"),
  ).toHaveLength(1);
  expect((await docDetail(server, base, addedSecond.path)).people).toEqual([
    { cardId: card.id, name: "DUPONT CHAUFFAGE SARL", kind: "company" },
  ]);
  expect(
    (await detailOf(server, `${cardsBase}/${card.id}`)).facts,
  ).toHaveLength(1);
  const logs = server.db
    .select()
    .from(activityEntry)
    .where(eq(activityEntry.summaryKey, "documentClassified"))
    .all();
  expect(logs).toHaveLength(2);
});

test("a card of another member is never chosen: a new card is created", async () => {
  scene = await readerScene();
  const { server, cardsBase, leaBrowser, setReply, upload } = scene;
  const created = await send(leaBrowser, cardsBase, "POST", {
    kind: "company",
    name: "Dupont Chauffage",
  });
  expect(created.status).toBe(201);
  const leaCard = z.object({ id: z.string() }).parse(await created.json());
  setReply(
    invoice([
      party("DUPONT CHAUFFAGE", "company", [
        { key: "adresse", value: "Lyon", where: "p. 1" },
      ]),
    ]),
  );
  const response = await upload(
    server.browser,
    "facture-autre.txt",
    "Facture DUPONT CHAUFFAGE.",
  );
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  const matching = (await allCards(server, cardsBase)).filter((one) =>
    one.name.toLowerCase().includes("dupont"),
  );
  expect(matching).toHaveLength(2);
  const createdByAgent = matching.find((one) => one.id !== leaCard.id);
  expect(createdByAgent).toMatchObject({
    kind: "company",
    status: "provisional",
    originDocPath: added.path,
  });
  if (!createdByAgent) throw new Error("missing card");
  expect(
    (await leaBrowser.get(`${cardsBase}/${createdByAgent.id}`)).status,
  ).toBe(404);
});

test("PUT people refuses a card the reader cannot see", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, leaBrowser, upload } = scene;
  const hidden = await send(server.browser, cardsBase, "POST", {
    kind: "company",
    name: "Société de Teo",
  });
  const hiddenCard = z.object({ id: z.string() }).parse(await hidden.json());
  const response = await upload(
    server.browser,
    "doc-simple.txt",
    "Un simple document.",
  );
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  const refused = await send(leaBrowser, `${base}/documents/people`, "PUT", {
    path: added.path,
    people: [hiddenCard.id],
  });
  expect(refused.status).toBe(400);
  const accepted = await send(
    server.browser,
    `${base}/documents/people`,
    "PUT",
    { path: added.path, people: [hiddenCard.id] },
  );
  expect(accepted.status).toBe(200);
  const detail = documentDetailSchema.parse(await accepted.json());
  expect(detail.people).toEqual([
    { cardId: hiddenCard.id, name: "Société de Teo", kind: "company" },
  ]);
  const logs = server.db
    .select()
    .from(activityEntry)
    .where(eq(activityEntry.summaryKey, "documentPeopleSet"))
    .all();
  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({ kind: "library" });
  // Léa cannot see Teo's card: clearing her links leaves his in place.
  const cleared = await send(leaBrowser, `${base}/documents/people`, "PUT", {
    path: added.path,
    people: [],
  });
  expect(cleared.status).toBe(200);
  const after = await docDetail(server, base, added.path);
  expect(after.people.map((one) => one.cardId)).toEqual([hiddenCard.id]);
});

test("words written by hand in a companion note survive notes and links", async () => {
  scene = await readerScene();
  const { server, ws, base, setReply, upload } = scene;
  setReply(invoice([party("Dupont Chauffage", "company")]));
  const added = documentDetailSchema.parse(
    await (await upload(server.browser, "facture.txt", "Facture.")).json(),
  );
  await idle();
  const file = join(
    server.dataDir,
    "workspaces",
    ws,
    "library",
    `${added.path}.md`,
  );
  await appendFile(file, "À la main.\n");
  const noted = await send(
    server.browser,
    `${base}/documents/notes?path=${encodeURIComponent(added.path)}`,
    "POST",
    { body: "Payée." },
  );
  expect(noted.status).toBe(200);
  const cleared = await send(
    server.browser,
    `${base}/documents/people`,
    "PUT",
    {
      path: added.path,
      people: [],
    },
  );
  expect(cleared.status).toBe(200);
  const detail = documentDetailSchema.parse(await cleared.json());
  expect(detail.notes.map((note) => note.body)).toEqual(["Payée."]);
  expect(await readFile(file, "utf8")).toContain("---\nÀ la main.\n\n## Note");
});

test("a Markdown file whose header looks like a companion's breaks no card", async () => {
  scene = await readerScene();
  const { server, cardsBase, upload } = scene;
  const text = "---\npeople: Paul\n---\nRéunion.";
  expect((await upload(server.browser, "reunion.md", text)).status).toBe(201);
  await idle();
  const created = await send(server.browser, cardsBase, "POST", {
    kind: "person",
    name: "Paul",
  });
  const { id } = z.object({ id: z.string() }).parse(await created.json());
  const opened = await server.browser.get(`${cardsBase}/${id}`);
  expect(opened.status).toBe(200);
});

test("a file that cannot be indexed leaves neither its bytes nor its rows", async () => {
  scene = await readerScene();
  const { server, ws, upload } = scene;
  ensureDocumentTables(server.db);
  server.db.run(sql`CREATE TRIGGER no_index BEFORE INSERT ON document_meta
    BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
  const refused = await upload(server.browser, "a.txt", "Facture.");
  expect(refused.status).toBe(500);
  const folder = join(server.dataDir, "workspaces", ws, "library", "documents");
  expect(await readdir(folder)).toEqual([]);
  expect(server.db.select().from(documentText).all()).toEqual([]);
});
