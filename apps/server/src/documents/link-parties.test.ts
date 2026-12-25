// A family's papers read one after the other, on a real database: one card per
// person, hardly a question, and never two people in one card.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { card, cardFact, circle, personQuestion } from "../db/schema.ts";
import {
  company,
  type LinkScene,
  linkScene,
  person,
} from "./link-parties-testing.ts";
import type { Relation } from "./relations.ts";

const oldHome = "27 rue du Port, 69003 Lyon";
const newHome = "14 avenue des Lilas, 69100 Villeurbanne";
const born = "Date de naissance";

let scene: LinkScene;
beforeEach(() => {
  scene = linkScene();
});
afterEach(() => scene.close());

const read: LinkScene["read"] = (...input) => scene.read(...input);
const cards = () => scene.db.select().from(card).all();
const names = () =>
  cards()
    .map((one) => one.name)
    .sort();
const idOf = (name: string) =>
  cards().find((one) => one.name === name)?.id ?? "";
const questions = () =>
  scene.db
    .select()
    .from(personQuestion)
    .all()
    .map((one) => one.question);

const paul = "M. Paul Martin";
const anne = "Mme Anne Martin";
const couple = (home: string) => [
  person(paul, { Adresse: home }),
  person(anne, { Adresse: home }),
];
const children = () =>
  read([
    ...couple(newHome),
    person("Zoé Martin", { Adresse: newHome, Statut: "Élève" }),
    person("Noé Martin", { Adresse: newHome, Statut: "Élève" }),
  ]);

test("a couple that moved is recognised together, without a question", () => {
  read(couple(newHome));
  expect(read(couple(oldHome))).toEqual([paul, anne]);
  // Both homes are known now: one of them alone is recognised too.
  expect(read([person(paul, { Adresse: oldHome })])).toEqual([paul]);
  expect(questions()).toEqual([]);
});

test("a homonym elsewhere is asked about, alone or beside someone living apart", () => {
  read(couple(newHome));
  expect(read([person(paul, { Adresse: oldHome })])).toEqual([]);
  // The son's lease: his mother stands surety from her own home.
  expect(
    read([
      person(paul, { Adresse: oldHome }),
      person(anne, { Adresse: newHome }),
    ]),
  ).toEqual([anne]);
  expect(questions()).toHaveLength(1);
  expect(names()).toEqual([anne, paul].sort());
});

test("a father and child named as in another family stay that other family", () => {
  children();
  const home = { Adresse: "3 quai Neuf, 13001 Marseille" };
  read([person("Mme Lina Martin", home)]);
  expect(
    read([
      person(paul, home),
      person("Mme Lina Martin", home),
      person("Zoé Martin", { ...home, Statut: "Élève" }),
    ]),
  ).toEqual(["Mme Lina Martin"]);
});

test("a child's identity card joins the pupil's card, not a namesake's", () => {
  children();
  expect(
    read([person("Zoé MARTIN", { [born]: "07/06/2014", Sexe: "F" })]),
  ).toEqual(["Zoé Martin"]);
  read([person("Jean Durand", { Adresse: oldHome })]);
  expect(read([person("Jean DURAND", { [born]: "07/06/2014" })])).toEqual([]);
  expect(questions()).toHaveLength(1);
  expect(names().filter((name) => /durand/iu.test(name))).toEqual([
    "Jean Durand",
  ]);
});

test("a lone first name makes no card and no question", () => {
  children();
  const before = names();
  read([company("Boulangerie Azur"), person("Zoé", { Fonction: "Caissière" })]);
  read([company("Café Lune"), person("Marc", { Caisse: "2" })]);
  read([person("Zoé"), person("Marc"), person("Noé")]);
  expect(questions()).toEqual([]);
  expect(names()).toEqual([...before, "Boulangerie Azur", "Café Lune"].sort());
});

test("a first name among its family is that relative", () => {
  children();
  // Read before the parents who tell the family.
  expect(read([person("Zoé"), person("Noé"), ...couple(newHome)])).toEqual([
    paul,
    anne,
    "Zoé Martin",
    "Noé Martin",
  ]);
  expect(questions()).toEqual([]);
  // One sign only may be a salesman called Noé: one question, once.
  read([paul, anne].map((name) => person(name)).concat(person("Noé")));
  read([person(paul), person("Noé")]);
  expect(questions()).toHaveLength(1);
});

test("a birth name, once known, is the same woman", () => {
  read([person("Mme Anne Martin née Rossi", { [born]: "22/09/1983" })]);
  expect(
    read([
      person("Mme Anne Rossi", {
        "Date et lieu de naissance": "22 septembre 1983 à Lyon (69003)",
      }),
    ]),
  ).toEqual([anne]);
  expect(names()).toEqual([anne]);
  // Her sister keeps her own card.
  read([person("Mme Lise Rossi")]);
  expect(names()).toEqual([anne, "Mme Lise Rossi"]);
});

test("« (fils) » beside « (fille) » is a kinship, except between two namesakes", () => {
  read([person(paul)]);
  read([person(`${paul} (fils)`), person("Mme Lise Martin (fille)")]);
  expect(names()).toEqual([paul, "Mme Lise Martin"]);
  read([
    person("M. Jean Roux"),
    person("M. Jean Roux (fils)"),
    person("Mme Eva Roux (fille)"),
  ]);
  expect(names()).toContain("M. Jean Roux (fils)");
});

test("a member named in a file is found before anyone opens People", () => {
  expect(read([person("M. Hugo VIDAL", { Adresse: newHome })])).toEqual([
    "Hugo Vidal",
  ]);
  expect(cards().filter((one) => one.name === "Hugo Vidal")).toMatchObject([
    { kind: "member", memberId: "human" },
  ]);
});

const tie = (
  partyId: number,
  party: string,
  to: string,
  relation: string,
  confidence: number,
  evidence = `${party}, même adresse`,
): Relation => ({
  partyId,
  party,
  cardId: idOf(to),
  relation,
  evidence,
  confidence,
});

// Two names, two homes: nothing but the reading says they are a couple.
const lise = "Mme Lise Rossi";
const apart = () => [
  person(paul, { Adresse: newHome }),
  person(lise, { Adresse: oldHome }),
];

test("a tie worded many ways is one question, gone once a document proves it", () => {
  read(apart());
  for (const word of ["conjoint", "conjoint probable", "époux"])
    read(apart(), [tie(1, paul, lise, word, 70), tie(2, lise, paul, word, 70)]);
  expect(questions()).toHaveLength(1);
  read(apart(), [
    tie(2, lise, paul, "épouse", 98, `Acte : ${lise}, son épouse`),
  ]);
  expect(questions()).toEqual([]);
  read(apart(), [tie(1, paul, lise, "partenaire", 70)]);
  expect(questions()).toEqual([]);
});

test("a refused tie is not asked again in other words", () => {
  read(apart());
  read(apart(), [tie(1, paul, lise, "conjoint", 70)]);
  scene.db.update(personQuestion).set({ answer: "no" }).run();
  read(apart(), [tie(1, paul, lise, "même foyer", 75)]);
  expect(questions()).toHaveLength(1);
  expect(ties()).toEqual([]);
});

const ties = () =>
  scene.db
    .select()
    .from(cardFact)
    .all()
    .filter((one) => one.key.includes(" · "));

test("an identity or another party's evidence is no tie", () => {
  read([...couple(newHome), company("Gaz Azur")]);
  read(
    [company("Gaz Azur"), ...couple(newHome)],
    [
      tie(
        1,
        "Gaz Azur",
        paul,
        "même personne",
        99,
        `Nom identique « ${paul} »`,
      ),
      tie(1, "Gaz Azur", anne, "parent", 95, `${paul} partage son adresse`),
      tie(1, "Gaz Azur", paul, "fournisseur", 97, "Gaz Azur émet la facture"),
    ],
  );
  expect(ties().map((one) => one.key)).toEqual(["fournisseur · Gaz Azur"]);
});

test("a household is one circle whatever the postcode, and not the seller's", () => {
  read([
    person(paul, { Adresse: "14 avenue des Lilas" }),
    person(anne, { Adresse: "14 avenue des Lilas" }),
  ]);
  read([person("Zoé Martin", { Adresse: newHome })]);
  read([
    person("M. Karim Rossi", { Adresse: newHome }),
    person("Mme Lina Rossi", { Adresse: newHome }),
    ...couple(oldHome),
  ]);
  const home = scene.db
    .select()
    .from(circle)
    .all()
    .filter((one) => one.name.includes("Lilas"));
  expect(home).toHaveLength(1);
  const inside = scene.db
    .select()
    .from(card)
    .where(eq(card.circleId, home[0]?.id ?? ""))
    .all();
  expect(inside.map((one) => one.name).sort()).toEqual(
    [paul, anne, "Zoé Martin"].sort(),
  );
});
