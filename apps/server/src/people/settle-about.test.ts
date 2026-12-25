import { afterEach, beforeEach, expect, test } from "vitest";
import { card, cardFact, personQuestion } from "../db/schema.ts";
import {
  company,
  type LinkScene,
  linkScene,
} from "../documents/link-parties-testing.ts";
import { settleAboutQuestions } from "./settle-about.ts";

let scene: LinkScene;
beforeEach(() => {
  scene = linkScene();
});
afterEach(() => scene.close());

test("open questions about what a card is are settled, the others stay", () => {
  const { db } = scene;
  scene.read([company("Piscine des Lilas"), company("Gaz Azur")]);
  const cards = db.select().from(card).all();
  const idOf = (name: string) => {
    const found = cards.find((one) => one.name === name);
    if (!found) throw Error(`no card ${name}`);
    return found;
  };
  const ask = (name: string, key: string, value: string, confidence: number) =>
    db
      .insert(personQuestion)
      .values({
        id: value,
        workspaceId: idOf(name).workspaceId,
        cardId: idOf(name).id,
        kind: "fact",
        payload: {
          key,
          value,
          source: "ticket.pdf",
          sourceDocPath: "documents/ticket.pdf",
          confidence,
          addedByMemberId: null,
        },
        question: value,
        recipientIds: [],
        createdAt: new Date(),
      })
      .run();
  ask("Piscine des Lilas", "Ce que c’est", "Piscine municipale", 70);
  ask("Gaz Azur", "Ce que c’est", "Peut-être un fournisseur", 40);
  ask("Gaz Azur", "tuteur · Zoé", "Zoé", 60);
  settleAboutQuestions(db);
  settleAboutQuestions(db);
  expect(
    db
      .select()
      .from(personQuestion)
      .all()
      .map((one) => one.id),
  ).toEqual(["Zoé"]);
  expect(
    db
      .select()
      .from(cardFact)
      .all()
      .filter((one) => one.key === "Ce que c’est")
      .map(({ cardId, value, confirmed }) => ({ cardId, value, confirmed })),
  ).toEqual([
    {
      cardId: idOf("Piscine des Lilas").id,
      value: "Piscine municipale",
      confirmed: true,
    },
  ]);
});
