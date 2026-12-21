// What a "no" does to a match question, and which companies ask one (D-302).
import { documentDetailSchema, personQuestionSchema, z } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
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

async function createCard(
  kind: "person" | "company",
  name: string,
  browser = scene.server.browser,
): Promise<string> {
  const response = await send(browser, scene.cardsBase, "POST", { kind, name });
  expect(response.status).toBe(201);
  return z.object({ id: z.string() }).parse(await response.json()).id;
}

async function questions() {
  const { server, cardsBase } = scene;
  const response = await server.browser.get(`${cardsBase}/questions`);
  return z.array(personQuestionSchema).parse(await response.json());
}

/** Reads a file naming this party, answers no, and says who it is linked to. */
async function refuse(kind: "person" | "company", name: string) {
  const { server, base, cardsBase } = scene;
  scene.setReply(invoice([party(name, kind)]));
  const added = documentDetailSchema.parse(
    await (await scene.upload(server.browser, "a.txt", "Facture.")).json(),
  );
  await idle();
  const [question] = await questions();
  if (!question) throw new Error("missing question");
  const url = `${cardsBase}/questions/${question.id}/answer`;
  const answered = await send(server.browser, url, "POST", { answer: "no" });
  expect(answered.status).toBe(200);
  const { people } = await docDetail(server, base, added.path);
  return { refused: question.cardId, linked: people.map((one) => one.cardId) };
}

test("no to one of two equal cards links the other, never the refused one", async () => {
  scene = await readerScene();
  const one = await createCard("company", "Dupont Chauffage");
  const two = await createCard("company", "Chauffage Dupont");
  const { refused, linked } = await refuse("company", "DUPONT CHAUFFAGE SARL");
  expect(linked).toEqual([refused === one ? two : one]);
});

test("no never links a card only another member may read", async () => {
  scene = await readerScene();
  await createCard("person", "Teo Babou");
  const hers = await createCard("person", "Theo Badou", scene.leaBrowser);
  const { linked } = await refuse("person", "Theo BADOU");
  expect(linked).toHaveLength(1);
  expect(linked).not.toContain(hers);
});

test("companies that only share some words ask nothing", async () => {
  scene = await readerScene();
  const { server, cardsBase, setReply, upload } = scene;
  await createCard("company", "Mairie de Lyon");
  setReply(invoice([party("Mairie de Paris", "company")]));
  await upload(server.browser, "a.txt", "Facture.");
  await idle();
  expect(await questions()).toEqual([]);
  const names = (await allCards(server, cardsBase)).map((card) => card.name);
  expect(names).toContain("Mairie de Paris");
});
