// Which card a tie is written on, and what a person already answered about it.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { card, cardFact, personQuestion } from "../db/schema.ts";
import { rememberRejection } from "../people/fact-review.ts";
import {
  company,
  type LinkScene,
  linkScene,
  person,
} from "./link-parties-testing.ts";
import type { Relation } from "./relations.ts";
import { claimsIdentity } from "./relations-known.ts";

let scene: LinkScene;
beforeEach(() => {
  scene = linkScene();
});
afterEach(() => scene.close());

const born = "Date de naissance";
const between = (
  [party, toParty]: [string, string],
  relation: string,
  confidence = 95,
  evidence = `${party} et ${toParty}`,
): Relation => ({
  partyId: 1,
  party,
  toPartyId: 2,
  toParty,
  cardId: "",
  relation,
  evidence,
  confidence,
});
const idOf = (name: string) =>
  scene.db.select().from(card).where(eq(card.name, name)).get()?.id ?? "";
const ties = () =>
  scene.db
    .select({ on: card.name, key: cardFact.key })
    .from(cardFact)
    .innerJoin(card, eq(card.id, cardFact.cardId))
    .all()
    .filter((one) => one.key.includes(" · "))
    .map((one) => `${one.on} ← ${one.key}`);

test("a tie turned round is not written on a card that is only a question", () => {
  const home = { Adresse: "27 rue du Port, 69003 Lyon" };
  read([person("M. Paul Roy", { ...home, [born]: "12/04/1985" })]);
  // Another address, no birth date alike: Paul is asked about, not linked.
  const paul = person("M. Paul Roy", {
    Adresse: "3 quai Neuf, 13001 Marseille",
    [born]: "12/04/1986",
  });
  const lea = person("Léa Roy", { [born]: "07/06/2014" });
  read([paul, lea], [between(["M. Paul Roy", "Léa Roy"], "enfant")]);
  expect(scene.db.select().from(personQuestion).all()).toHaveLength(1);
  expect(ties()).toEqual([]);
});

test("a tie turned round never shows a card's name to who cannot see it", () => {
  // The owner's own card of the mother: a guest does not see it.
  read([person("Mme Anne Roy", { [born]: "12/04/1985" })]);
  const lea = person("Léa Roy", { [born]: "07/06/2014" });
  const anne = person("Anne ROY", { [born]: "12/04/1985" });
  const said = between(["Léa Roy", "Anne ROY"], "mère");
  scene.read([lea, anne], [said], "guest");
  expect(ties()).toEqual([]);
  // For the owner, who sees both, it lands on the child.
  read([lea, anne], [said]);
  expect(ties()).toEqual(["Léa Roy ← mère · Mme Anne Roy"]);
});

test("a tie someone refused stays refused, whatever the next evidence", () => {
  const two: [string, string] = ["Gaz Azur", "Paul Roy"];
  const parties = [company("Gaz Azur"), person("Paul Roy")];
  read(parties);
  rememberRejection(scene.db, idOf("Paul Roy"), {
    key: "fournisseur · Gaz Azur",
    value: "Gaz Azur — facture",
  });
  read(parties, [between(two, "Fournisseur", 98, "Gaz Azur, contrat")]);
  expect(ties()).toEqual([]);
});

test("a sure « client » leaves the open question about a marriage", () => {
  const two: [string, string] = ["M. Paul Roy", "Mme Anne Vidal"];
  const parties = two.map((name) => person(name));
  read(parties, [between(two, "conjoint", 70)]);
  read(parties, [between(two, "client", 98)]);
  expect(scene.db.select().from(personQuestion).all()).toHaveLength(1);
});

test("one same address or household is a tie, one same person is not", () => {
  expect(claimsIdentity("同一世帯")).toBe(false);
  expect(claimsIdentity("同一住所")).toBe(false);
  expect(claimsIdentity("同一人物")).toBe(true);
  expect(claimsIdentity("同一会社")).toBe(true);
});

function read(...input: Parameters<LinkScene["read"]>) {
  return scene.read(...input);
}
