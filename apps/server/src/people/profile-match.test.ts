import { expect, test } from "vitest";
import { sameAddress } from "./field-compare.ts";
import { bestCandidate } from "./identity-resolve.ts";
import { profileOf } from "./profile-match.ts";

const born = (value: string, key = "Date de naissance") => [
  ...(profileOf([{ key, value }]).get("birthDate") ?? []),
];

test("a birth date is one date however it is written", () => {
  for (const written of [
    "1981-03-04",
    "04/03/1981",
    "4 mars 1981",
    "4 mars 1981 (1981-03-04)",
    "March 4, 1981",
    "4 de marzo de 1981",
    "4. März 1981",
  ])
    expect(born(written)).toEqual(["1981-03-04"]);
  expect(
    born("1er août 1981 à Lyon (69003)", "Date et lieu de naissance"),
  ).toEqual(["1981-08-01"]);
  expect(born("en 1981")).toEqual([]);
  expect(born("31 février 1981")).toEqual([]);
});

test("one street name in two towns is two addresses", () => {
  expect(
    sameAddress(
      "12 rue de la gare 69100 villeurbanne",
      "12 rue de la gare 75012 paris",
    ),
  ).toBe(false);
  expect(
    sameAddress("12 rue de la gare", "12 rue de la gare 75012 paris"),
  ).toBe(true);
});

test("one wrong digit in a birth date asks, another date does not", () => {
  const paul = {
    id: "paul",
    kind: "person" as const,
    names: ["Paul Martin"],
    facts: [{ key: "Date de naissance", value: "14/03/1981" }],
  };
  const read = (value: string) =>
    bestCandidate(
      "Paul Martin",
      { kind: "person", data: [{ key: "Date de naissance", value }] },
      [paul],
      80,
    );
  expect(read("1990-07-22")).toBeUndefined();
  const slip = read("14/03/1984");
  expect(slip?.score).toBeGreaterThanOrEqual(50);
  expect(slip?.score).toBeLessThan(80);
  expect(read("02/11/2011")).toBeUndefined();
});

test("« Mlle » says nothing of an age", () => {
  const lea = {
    id: "lea",
    kind: "person" as const,
    names: ["Léa Martin"],
    facts: [{ key: "Date de naissance", value: "07/06/2015" }],
  };
  const best = bestCandidate(
    "Mlle Léa Martin",
    { kind: "person", data: [] },
    [lea],
    80,
  );
  expect(best?.score).toBeGreaterThanOrEqual(80);
});
