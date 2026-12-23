// The agent says what a party is, from the file or what it knows (D-306).
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { personQuestion } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { listQuestions } from "../people/card-questions.ts";
import { detailOf } from "./people-testing.ts";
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

test("a well-known body is described on its card, a sure one is confirmed, a guess is asked to the uploader", async () => {
  scene = await readerScene();
  const { server, cardsBase, setReply, upload, leaBrowser, leaMemberId } =
    scene;
  setReply(
    invoice([
      {
        ...party("MSA", "company"),
        about: {
          text: "Caisse de sécurité sociale des agriculteurs",
          fromKnowledge: true,
          confidence: 84,
        },
      },
      {
        ...party("Kervalec", "company"),
        about: {
          text: "Peut-être une entreprise de travaux",
          fromKnowledge: true,
          confidence: 40,
        },
      },
      {
        ...party("Banque Plume", "company"),
        about: { text: "Banque", fromKnowledge: false, confidence: 100 },
      },
    ]),
  );
  await upload(leaBrowser, "appel-msa.txt", "MSA, appel de cotisations.");
  await idle();
  const cards = await allCards(server, cardsBase);
  const msa = cards.find((one) => one.name === "MSA");
  const kervalec = cards.find((one) => one.name === "Kervalec");
  const bank = cards.find((one) => one.name === "Banque Plume");
  if (!msa || !kervalec || !bank) throw new Error("missing cards");
  // Sure at 100: written as confirmed, never asked (D-315).
  expect((await detailOf(server, `${cardsBase}/${bank.id}`)).facts).toEqual([
    expect.objectContaining({ value: "Banque", confirmed: true }),
  ]);
  expect((await detailOf(server, `${cardsBase}/${msa.id}`)).facts).toEqual([
    expect.objectContaining({
      key: "Ce que c’est",
      value: "Caisse de sécurité sociale des agriculteurs",
      source: "Connaissances de l’agent",
      confidence: 84,
      confirmed: false,
    }),
  ]);
  expect((await detailOf(server, `${cardsBase}/${kervalec.id}`)).facts).toEqual(
    [],
  );
  const asked = server.db
    .select()
    .from(personQuestion)
    .where(eq(personQuestion.cardId, kervalec.id))
    .all();
  expect(asked).toHaveLength(1);
  expect(asked[0]?.recipientIds).toContain(leaMemberId);
  expect(asked[0]?.question).toContain("Peut-être une entreprise de travaux");
  // Léa does not see the card, but the paper is hers: the question reaches her.
  const open = listQuestions(server.db, scene.ws, leaMemberId);
  expect(open.map((one) => one.id)).toContain(asked[0]?.id);
});
