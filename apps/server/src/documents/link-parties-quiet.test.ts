// What the agent settles by itself: no question about what harms nobody, what
// the cards already back, or who is plainly the same (D-419).
import { afterEach, beforeEach, expect, test } from "vitest";
import { card, cardFact, personQuestion } from "../db/schema.ts";
import {
  company,
  type LinkScene,
  linkScene,
  person,
} from "./link-parties-testing.ts";
import type { Relation } from "./relations.ts";

const oldHome = "27 rue du Port, 69003 Lyon";
const newHome = "14 avenue des Lilas, 69100 Villeurbanne";
const paul = "M. Paul Martin";
const anne = "Mme Anne Martin";

let scene: LinkScene;
beforeEach(() => {
  scene = linkScene();
});
afterEach(() => scene.close());

const read: LinkScene["read"] = (...input) => scene.read(...input);
const questions = () => scene.db.select().from(personQuestion).all();
const couple = (home: string) =>
  [paul, anne].map((name) => person(name, { Adresse: home }));
const tie = (
  partyId: number,
  party: string,
  to: string,
  relation: string,
  confidence: number,
): Relation => ({
  partyId,
  party,
  cardId:
    scene.db
      .select()
      .from(card)
      .all()
      .find((one) => one.name === to)?.id ?? "",
  relation,
  evidence: `${party}, en-tête`,
  confidence,
});
const ties = () =>
  scene.db
    .select()
    .from(cardFact)
    .all()
    .filter((one) => one.key.includes(" · "))
    .map((one) => ({ key: one.key, confirmed: one.confirmed }));

test("what the cards back or what harms nobody is kept without a question", () => {
  read([...couple(newHome), person("Zoé Martin"), company("Gaz Azur")]);
  read(
    [...couple(newHome), person("Zoé Martin"), company("Gaz Azur")],
    [
      tie(1, paul, anne, "conjoint", 60),
      tie(2, anne, "Zoé Martin", "mère", 70),
      tie(4, "Gaz Azur", paul, "fournisseur", 60),
    ],
  );
  expect(questions()).toEqual([]);
  expect(ties()).toHaveLength(3);
  expect(ties().every((one) => one.confirmed)).toBe(true);
  // Read again for sure, in the same words: one tie, not two.
  read(couple(newHome), [tie(2, anne, "Zoé Martin", "mère", 95)]);
  expect(ties().filter((one) => one.key.startsWith("mère"))).toHaveLength(1);
});

test("an unsure detail is dropped, kept or set apart, never asked of a shop", () => {
  const shop = company("Garage Azur");
  const said = {
    TVA: "mentionnée sans numéro",
    Téléphone: "04 72 023",
    "Service émetteur": "Atelier",
    SIRET: "512 345 678 10012",
  };
  shop.data = person("", said).data.map((one) => ({ ...one, confidence: 70 }));
  read([shop]);
  const facts = scene.db.select().from(cardFact).all();
  expect(facts.map((one) => [one.key, one.confirmed])).toEqual([
    ["Service émetteur", true],
    ["SIRET", false],
  ]);
});

test("a body named with its place, its branch or its town alone is one card", () => {
  const at = (name: string, home: string) => ({
    ...person(name, { Adresse: home }),
    kind: "company" as const,
  });
  const caf = "Caisse d'allocations familiales";
  read([company(caf)]);
  expect(read([at(`${caf} du Rhône`, oldHome)])).toEqual([caf]);
  const centre = "Centre des finances publiques de Villeurbanne";
  const taxes = `Direction générale des Finances publiques — ${centre}`;
  read([at(taxes, newHome)]);
  expect(read([at(centre, newHome)])).toEqual([taxes]);
  read([at("École des Lilas", newHome)]);
  expect(read([at("École des Lilas", "69100 Villeurbanne")])).toEqual([
    "École des Lilas",
  ]);
  expect(questions()).toEqual([]);
  // The same school name in another town may well be another school.
  read([at("École des Lilas", "3 quai Neuf, 13001 Marseille")]);
  expect(questions()).toHaveLength(1);
});

test("« Famille Martin » is nobody, a child beside a relative is that child", () => {
  read([person(anne), person("Zoé Martin"), person("Noé Martin")]);
  expect(read([person("Famille Martin")])).toEqual([]);
  const enrolled = (name: string) => ({
    ...person(name),
    role: "enfant inscrit",
  });
  expect(read([person(anne), enrolled("Zoé"), enrolled("Noé")])).toEqual([
    anne,
    "Zoé Martin",
    "Noé Martin",
  ]);
  expect(questions()).toEqual([]);
});
