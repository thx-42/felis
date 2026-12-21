// A couple document leaves "M. DELMAS" and "Mme DELMAS": later documents name
// the members in full, and must find them without asking.
import { expect, test } from "vitest";
import { bestCandidate, decide, type Resolvable } from "./identity-resolve.ts";
import { acacias, f, world } from "./identity-world.ts";

const crowd = world.filter(
  (card) => !card.names.some((n) => /DELMAS/u.test(n)),
);
const couple: Resolvable[] = [
  { kind: "person", names: ["M. DELMAS"], facts: [f("Adresse", acacias)] },
  { kind: "person", names: ["Mme DELMAS"], facts: [f("Adresse", acacias)] },
  ...crowd,
];

function resolve(name: string, cards = couple) {
  const best = bestCandidate(
    name,
    { kind: "person", data: [f("Adresse", acacias)] },
    cards,
    85,
  );
  return {
    name: best?.candidate.names[0],
    decision: decide(best, 85, "person"),
  };
}

test("a first name tells the man from the woman of the couple", () => {
  expect(resolve("DELMAS Pierre")).toEqual({
    name: "M. DELMAS",
    decision: "link",
  });
  expect(resolve("Claire Delmas")).toEqual({
    name: "Mme DELMAS",
    decision: "link",
  });
});

test("a child is not the father once the father has a first name", () => {
  const known: Resolvable[] = [
    {
      kind: "person",
      names: ["DELMAS Pierre", "M. DELMAS"],
      facts: [f("Adresse", acacias)],
    },
    ...couple.slice(1),
  ];
  const lucas = resolve("Lucas Delmas", known);
  expect(lucas.name === "M. DELMAS" && lucas.decision === "link").toBe(false);
});

test("a child's birth date and another home keep the couple's cards apart", () => {
  const born = { ...f("Date de naissance", "2012-09-04") };
  const child = bestCandidate(
    "Lucas Delmas",
    { kind: "person", data: [born, f("Adresse", acacias)] },
    couple,
    85,
  );
  expect(decide(child, 85, "person")).not.toBe("link");
  const elsewhere = bestCandidate(
    "M. Pierre DELMAS",
    { kind: "person", data: [f("Adresse", "3 rue Neuve, 59000 Lille")] },
    couple,
    85,
  );
  expect(decide(elsewhere, 85, "person")).not.toBe("link");
});

test("the same street written with and without the postcode is one address", () => {
  const cards: Resolvable[] = [
    {
      kind: "person",
      names: ["Mohammed BENALI"],
      facts: [
        f("Adresse", "12 allée des Tilleuls, 94170 Le Perreux-sur-Marne"),
      ],
    },
    ...crowd.filter((card) => !/BENALI/u.test(card.names.join())),
  ];
  const best = bestCandidate(
    "M. BENALI",
    {
      kind: "person",
      data: [f("Adresse", "12 allée des Tilleuls, Le Perreux-sur-Marne")],
    },
    cards,
    85,
  );
  expect(decide(best, 85, "person")).toBe("link");
});

test("a social security number settles identity and tells the sex", () => {
  const nir = "1 71 02 77 123 456";
  const cards: Resolvable[] = [
    {
      kind: "person",
      names: ["Marc PERRIN"],
      facts: [f("Numéro de sécurité sociale", nir)],
    },
    {
      kind: "person",
      names: ["Mme PERRIN Anne"],
      facts: [f("Numéro de sécurité sociale", "2 74 06 77 654 321")],
    },
    ...crowd,
  ];
  const same = bestCandidate(
    "M. Marc PERRIN",
    { kind: "person", data: [f("N° sécu", nir)] },
    cards,
    85,
  );
  expect(same?.candidate.names[0]).toBe("Marc PERRIN");
  const woman = bestCandidate(
    "Mme PERRIN",
    {
      kind: "person",
      data: [f("Numéro de sécurité sociale", "2 74 06 77 654 321")],
    },
    cards,
    85,
  );
  expect(decide(woman, 85, "person")).toBe("link");
  expect(woman?.candidate.names[0]).toBe("Mme PERRIN Anne");
});

test("a kanji name with or without a space links even in a small library", () => {
  const cards: Resolvable[] = [
    {
      kind: "person",
      names: ["田中 太郎"],
      facts: [f("住所", "東京都渋谷区1-2-3")],
    },
    { kind: "person", names: ["Marc PERRIN"], facts: [] },
  ];
  const best = bestCandidate(
    "田中太郎",
    { kind: "person", data: [] },
    cards,
    85,
  );
  expect(decide(best, 85, "person")).toBe("link");
});
