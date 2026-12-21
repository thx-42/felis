// Identity rules on fictional people: civility, sex, couples and relatives.
import { personQuestionSchema, z } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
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

const home = {
  key: "Adresse",
  value: "8 rue des Acacias, 77120 Coulommiers",
  where: "p. 1",
};

async function card(kind: "person" | "company", name: string) {
  const response = await send(scene.server.browser, scene.cardsBase, "POST", {
    kind,
    name,
  });
  expect(response.status).toBe(201);
}
async function read(
  name: string,
  text: string,
  parties: ReturnType<typeof party>[],
) {
  scene.setReply(invoice(parties));
  await scene.upload(scene.server.browser, name, text);
  await idle();
}
async function people() {
  const rows = await allCards(scene.server, scene.cardsBase);
  return rows.filter((one) => one.kind === "person").map((one) => one.name);
}
async function questions() {
  const rows = z
    .array(personQuestionSchema)
    .parse(
      await (
        await scene.server.browser.get(`${scene.cardsBase}/questions`)
      ).json(),
    );
  return rows.filter((one) => one.kind === "match").map((one) => one.question);
}

test("the same name written another way links without asking, a relative stays another card", async () => {
  scene = await readerScene();
  await card("person", "M. DURAND Paul");
  await read("devis-1.txt", "Devis pour DURAND PAUL.", [
    party("DURAND PAUL", "person", [home]),
    party("DURAND Lea", "person", [home]),
  ]);
  expect(await questions()).toEqual([]);
  const names = await people();
  expect(names.filter((n) => /paul/i.test(n))).toHaveLength(1);
  expect(names).toContain("DURAND Lea");
});

test("two tenants of one address never ask whether they are one person", async () => {
  scene = await readerScene();
  await read(
    "quittance.txt",
    "Quittance pour M. ROSSI Luca et M. KARIMI Samir.",
    [
      party("M. ROSSI Luca", "person", [home]),
      party("M. KARIMI Samir", "person", [home]),
    ],
  );
  await read("quittance-2.txt", "Quittance de mars pour M. KARIMI Samir.", [
    party("M. KARIMI Samir", "person", [home]),
  ]);
  expect(await questions()).toEqual([]);
  expect((await people()).filter((n) => /rossi|karimi/i.test(n))).toHaveLength(
    2,
  );
});

test("a couple on a document is two people, a man and a woman", async () => {
  scene = await readerScene();
  await read("devis-2.txt", "Devis adressé à Mr et Mme MARTIN.", [
    party("Mr et Mme MARTIN", "person", [home]),
  ]);
  const names = await people();
  expect(names.filter((n) => /martin/i.test(n)).sort()).toEqual([
    "Mme MARTIN",
    "Mr MARTIN",
  ]);
  expect(await questions()).toEqual([]);
});

test("a later document gives the man of a couple his first name: one question, then one card", async () => {
  scene = await readerScene();
  await read("devis-3.txt", "Devis adressé à Mr et Mme MARTIN.", [
    party("Mr et Mme MARTIN", "person", [home]),
  ]);
  await read("facture-3.txt", "Facture de MARTIN Pierre.", [
    party("MARTIN Pierre", "person", [home]),
  ]);
  expect((await people()).filter((n) => /martin/i.test(n)).sort()).toEqual([
    "Mme MARTIN",
    "Mr MARTIN",
  ]);
  const [question] = z
    .array(personQuestionSchema)
    .parse(
      await (
        await scene.server.browser.get(`${scene.cardsBase}/questions`)
      ).json(),
    )
    .filter((one) => one.kind === "match");
  if (!question) throw new Error("missing question");
  await send(
    scene.server.browser,
    `${scene.cardsBase}/questions/${question.id}/answer`,
    "POST",
    { answer: "yes" },
  );
  expect((await people()).filter((n) => /martin/i.test(n)).sort()).toEqual([
    "Mme MARTIN",
    "Mr MARTIN Pierre",
  ]);
});
