import { expect, test } from "vitest";
import { betweenParties, namedRelations } from "./relations-party.ts";

const said = { relation: "supplier", evidence: "header", confidence: 95 };
const parties = [
  { name: "Gaz SA", kind: "company" as const, role: "émetteur" },
  { name: "M. et Mme Roy", kind: "person" as const, role: "client" },
];

test("a tie between two parties lands on each card the other one was given", () => {
  const named = namedRelations(
    [{ ...said, partyId: 1, toPartyId: 2 }],
    parties,
    new Map(),
  );
  const cards = [new Set(["gas"]), new Set(["him", "her"])];
  expect(
    betweenParties(named, parties, cards).map((one) => [one.party, one.cardId]),
  ).toEqual([
    ["Gaz SA", "him"],
    ["Gaz SA", "her"],
  ]);
});

test("a short card id gives the real card; a made-up one or oneself gives nothing", () => {
  const ids = new Map([["c1", "real"]]);
  const named = namedRelations(
    [
      { ...said, partyId: 1, cardId: "c1" },
      { ...said, partyId: 1, cardId: "c9" },
      { ...said, partyId: 1, toPartyId: 1 },
    ],
    parties,
    ids,
  );
  expect(named.map((one) => one.cardId)).toEqual(["real"]);
});

test("a tie told backwards is turned round by the roles the file gives", () => {
  const ends = (relation: string) =>
    namedRelations(
      [{ ...said, relation, partyId: 1, toPartyId: 2 }],
      parties,
      new Map(),
    ).map((one) => [one.party, one.toParty]);
  expect(ends("client")).toEqual([["M. et Mme Roy", "Gaz SA"]]);
  expect(ends("fournisseur")).toEqual([["Gaz SA", "M. et Mme Roy"]]);
});

test("a spouse given as the bank is the other person the clue names, or nobody", () => {
  const person = (name: string) => ({
    name,
    kind: "person" as const,
    role: "titulaire",
  });
  const joint = [
    { name: "Banque du Rhône", kind: "company" as const, role: "émetteur" },
    person("M. Paul Roy-Vidal"),
    person("Mme Anne Roy-Vidal"),
  ];
  const ends = (evidence: string) =>
    namedRelations(
      [{ ...said, relation: "conjoint", evidence, partyId: 1, toPartyId: 2 }],
      joint,
      new Map(),
    ).map((one) => [one.party, one.toParty]);
  expect(ends("Compte joint de Paul et Anne Roy-Vidal")).toEqual([
    ["Mme Anne Roy-Vidal", "M. Paul Roy-Vidal"],
  ]);
  expect(ends("Compte joint")).toEqual([]);
});

test("an employee is not told backwards because the other side is the employer", () => {
  const ends = (relation: string, role: string) =>
    namedRelations(
      [{ ...said, relation, partyId: 1, toPartyId: 2 }],
      [
        { name: "Paul Roy", kind: "person" as const, role: "salarié" },
        { name: "Azur SA", kind: "company" as const, role },
      ],
      new Map(),
    ).map((one) => one.party);
  expect(ends("employé", "employeur")).toEqual(["Paul Roy"]);
  expect(ends("assuré", "assureur")).toEqual(["Paul Roy"]);
  expect(ends("empleado", "empleador")).toEqual(["Paul Roy"]);
  expect(ends("client", "cliente")).toEqual(["Azur SA"]);
});

test("a card's short id never reaches the person", () => {
  const [tie] = namedRelations(
    [{ ...said, partyId: 1, cardId: "c1", evidence: "la fiche c1, pas c7" }],
    parties,
    new Map([["c1", "card-1"]]),
    new Map([["c1", "Tom Roy"]]),
  );
  expect(tie?.evidence).toBe("la fiche Tom Roy, pas c7");
});
