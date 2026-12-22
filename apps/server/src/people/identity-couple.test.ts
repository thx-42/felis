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

test("a first name tells which half of the couple to ask about", () => {
  expect(resolve("DELMAS Pierre")).toEqual({
    name: "M. DELMAS",
    decision: "ask",
  });
  expect(resolve("Claire Delmas")).toEqual({
    name: "Mme DELMAS",
    decision: "ask",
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

const martin = (extra: string[] = []): Resolvable[] => [
  {
    kind: "person",
    names: ["M. MARTIN Paul"],
    facts: [
      f("Adresse", acacias),
      f("Date de naissance", "1975-11-20"),
      ...extra.map((v) => f("Téléphone", v)),
    ],
  },
  ...crowd,
];
const answer = (
  name: string,
  data: ReturnType<typeof f>[],
  cards: Resolvable[],
) => {
  const best = bestCandidate(name, { kind: "person", data }, cards, 85);
  return decide(best, 85, "person");
};

test("the same full name at another home is a question, unless an identifier agrees", () => {
  const elsewhere = f("Adresse", "3 rue Neuve, 59000 Lille");
  expect(answer("M. MARTIN Paul", [elsewhere], martin())).toBe("ask");
  expect(
    answer(
      "M. MARTIN Paul",
      [elsewhere, f("Date de naissance", "1975-11-20")],
      martin(),
    ),
  ).toBe("link");
});

test("a birth date of the same year but another day is another person", () => {
  expect(
    answer(
      "M. MARTIN Paul",
      [f("Adresse", acacias), f("Date de naissance", "1975-03-01")],
      martin(),
    ),
  ).not.toBe("link");
});

test("a first name the family card does not have is a question, never a silent merge", () => {
  const cards: Resolvable[] = [
    { kind: "person", names: ["M. DELMAS"], facts: [f("Adresse", acacias)] },
    ...crowd,
  ];
  expect(answer("M. DELMAS Hugo", [f("Adresse", acacias)], cards)).toBe("ask");
});

test("a lost name prefix or a half of a compound first name does not link", () => {
  const cards: Resolvable[] = [
    { kind: "person", names: ["M. ALI Karim"], facts: [f("Adresse", acacias)] },
    {
      kind: "person",
      names: ["M. DUPONT Jean-Pierre"],
      facts: [f("Adresse", acacias)],
    },
    ...crowd,
  ];
  expect(answer("M. BEN ALI Karim", [f("Adresse", acacias)], cards)).not.toBe(
    "link",
  );
  expect(answer("M. DUPONT Jean", [f("Adresse", acacias)], cards)).not.toBe(
    "link",
  );
  expect(
    answer(
      "M. BENALI Karim",
      [f("Adresse", acacias)],
      [
        {
          kind: "person",
          names: ["M. BEN ALI Karim"],
          facts: [f("Adresse", acacias)],
        },
        ...crowd,
      ],
    ),
  ).toBe("link");
});

test("a bare « M. BENALI » is the father, not the son who has a birth date", () => {
  const home = f("Adresse", acacias);
  const cards: Resolvable[] = [
    { kind: "person", names: ["Mohammed BENALI"], facts: [home] },
    {
      kind: "person",
      names: ["Adam BENALI"],
      facts: [home, f("Date de naissance", "2017-03-02")],
    },
    ...crowd.filter((card) => !/BENALI/u.test(card.names.join())),
  ];
  const best = bestCandidate(
    "M. BENALI",
    { kind: "person", data: [home] },
    cards,
    85,
  );
  expect(best?.candidate.names[0]).toBe("Mohammed BENALI");
  expect(decide(best, 85, "person")).toBe("link");
});
