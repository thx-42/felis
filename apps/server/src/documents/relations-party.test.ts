import { expect, test } from "vitest";
import { betweenParties, namedRelations } from "./relations-party.ts";

const said = { relation: "supplier", evidence: "header", confidence: 95 };
const parties = [{ name: "Gaz SA" }, { name: "M. et Mme Roy" }];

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
