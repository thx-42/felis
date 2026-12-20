// Card details and graphs follow the documents linked to people.
import { documentDetailSchema, libraryGraphSchema, z } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { detailOf, send } from "./people-testing.ts";
import { pathQuery } from "./testing-documents.ts";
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

async function twoInvoices(current: ReaderScene) {
  const { server, cardsBase, setReply, upload } = current;
  setReply(
    invoice([
      party("DUPONT CHAUFFAGE SARL", "company", [
        { key: "adresse", value: "Lyon", where: "p. 1" },
      ]),
    ]),
  );
  const first = await upload(
    server.browser,
    "facture-1.txt",
    "Facture DUPONT CHAUFFAGE SARL.",
  );
  const docOne = documentDetailSchema.parse(await first.json());
  await idle();
  setReply(
    invoice(
      [
        party("Dupont Chauffage", "company"),
        party("AGENCE DU PARC", "company"),
      ],
      "2026-12-02",
    ),
  );
  const second = await upload(
    server.browser,
    "facture-2.txt",
    "Facture Dupont Chauffage et Agence du Parc.",
  );
  const docTwo = documentDetailSchema.parse(await second.json());
  await idle();
  const companies = (await allCards(server, cardsBase)).filter(
    (one) => one.kind === "company",
  );
  const dupont = companies.find((one) =>
    one.name.toLowerCase().includes("dupont"),
  );
  const agence = companies.find((one) =>
    one.name.toLowerCase().includes("agence"),
  );
  if (!dupont || !agence) throw new Error("missing cards");
  return { docOne, docTwo, dupont, agence };
}

test("card detail lists its documents and the card graph its relatives", async () => {
  scene = await readerScene();
  const { server, cardsBase } = scene;
  const { docOne, docTwo, dupont, agence } = await twoInvoices(scene);
  const card = await detailOf(server, `${cardsBase}/${dupont.id}`);
  expect(card.documents).toEqual([
    {
      path: docOne.path,
      name: "facture-1.txt",
      type: "Facture",
      date: "2026-11-03",
    },
    {
      path: docTwo.path,
      name: "facture-2.txt",
      type: "Facture",
      date: "2026-12-02",
    },
  ]);
  const graph = libraryGraphSchema.parse(
    await (await server.browser.get(`${cardsBase}/${dupont.id}/graph`)).json(),
  );
  expect(graph.nodes).toEqual(
    expect.arrayContaining([
      {
        id: `person:${dupont.id}`,
        path: null,
        title: dupont.name,
        kind: "person",
      },
      {
        id: `person:${agence.id}`,
        path: null,
        title: agence.name,
        kind: "person",
      },
      expect.objectContaining({
        path: docTwo.path,
        title: "facture-2.txt",
        kind: "document",
      }),
    ]),
  );
  expect(graph.edges).toContainEqual({
    from: `person:${dupont.id}`,
    to: `person:${agence.id}`,
  });
});

test("a document graph shows its visible people around it", async () => {
  scene = await readerScene();
  const { server, base } = scene;
  const { docTwo, dupont, agence } = await twoInvoices(scene);
  const graph = libraryGraphSchema.parse(
    await (
      await server.browser.get(`${base}/graph?${pathQuery(docTwo.path)}`)
    ).json(),
  );
  expect(graph.nodes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        path: docTwo.path,
        title: "facture-2.txt",
        kind: "document",
      }),
      expect.objectContaining({
        id: `person:${dupont.id}`,
        kind: "person",
      }),
      expect.objectContaining({
        id: `person:${agence.id}`,
        kind: "person",
      }),
    ]),
  );
});

test("merging a card moves the document link, deleting removes it", async () => {
  scene = await readerScene();
  const { server, base, cardsBase, setReply, upload } = scene;
  setReply(invoice([party("Agence Immo", "company")]));
  const response = await upload(
    server.browser,
    "bail.txt",
    "Bail avec Agence Immo.",
  );
  const added = documentDetailSchema.parse(await response.json());
  await idle();
  const from = (await allCards(server, cardsBase)).find(
    (one) => one.name === "Agence Immo",
  );
  if (!from) throw new Error("missing card");
  const intoRes = await send(server.browser, cardsBase, "POST", {
    kind: "company",
    name: "Cabinet Martin",
  });
  const into = z.object({ id: z.string() }).parse(await intoRes.json());
  const merged = await send(
    server.browser,
    `${cardsBase}/${from.id}/merge`,
    "POST",
    { into: into.id },
  );
  expect(merged.status).toBe(200);
  expect((await docDetail(server, base, added.path)).people).toEqual([
    { cardId: into.id, name: "Cabinet Martin", kind: "company" },
  ]);
  expect(
    (await detailOf(server, `${cardsBase}/${into.id}`)).documents.map(
      (one) => one.path,
    ),
  ).toEqual([added.path]);
  expect(
    (await send(server.browser, `${cardsBase}/${into.id}`, "DELETE")).status,
  ).toBe(204);
  expect((await docDetail(server, base, added.path)).people).toEqual([]);
});
