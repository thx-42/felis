import { expect, test } from "vitest";
import { bestCandidate, decide } from "./identity-resolve.ts";
import { companyClues, normalizedPartyName } from "./name-company.ts";

test("company abbreviations are spelled out", () => {
  expect(normalizedPartyName("Ets Dupont")).toBe(
    normalizedPartyName("Établissements Dupont"),
  );
  expect(normalizedPartyName("Dupont et Cie")).toBe(
    normalizedPartyName("Dupont Compagnie"),
  );
});

test("a whole company name proves more as the space grows", () => {
  const bits = (size: number) =>
    companyClues("Maison Indigo", "MAISON INDIGO SARL", size).clues[0]?.bits;
  expect(bits(10)).toBe(9);
  expect(bits(200)).toBeGreaterThan(10);
});

test("a company name split by a space is the same name", () => {
  expect(
    companyClues("Garage Belle Vue", "Garage Bellevue SARL").clues[0]?.bits,
  ).toBeGreaterThanOrEqual(9);
});

test("a dotted acronym matches the full name that contains it", () => {
  expect(
    companyClues("S.G.E.", "Société Générale d'Entretien SGE").clues[0]?.bits,
  ).toBeGreaterThanOrEqual(9);
  expect(
    companyClues("S.G.E.", "Société Générale d'Entretien").clues[0]?.bits,
  ).toBeLessThan(0);
});

test("a generic word such as « association » is not part of the name", () => {
  expect(normalizedPartyName("ASSOCIATION Les Amis du Port")).toBe(
    normalizedPartyName("Les Amis du Port"),
  );
});

test("an acronym is the organisation it shortens, in the same place", () => {
  const bits = (name: string) =>
    companyClues(name, "Caisse primaire d'assurance maladie du Rhône").clues[0]
      ?.bits;
  expect(bits("CPAM du Rhône")).toBeGreaterThanOrEqual(9);
  expect(bits("CPAM de l'Isère")).toBeLessThan(5);
  expect(bits("CPA du Rhône")).toBeLessThan(5);
});

test("three letters alone only ask whether they are that company", () => {
  const verdict = (name: string, card: string) =>
    decide(
      bestCandidate(
        name,
        { kind: "company", data: [] },
        [{ kind: "company", names: [card], facts: [] }],
        85,
      ),
      85,
      "company",
    );
  expect(verdict("MMA", "Moto Monde Aquitaine")).toBe("ask");
  expect(verdict("Moto Monde Aquitaine", "MMA")).toBe("ask");
  expect(verdict("CPAM", "Caisse primaire d'assurance maladie")).toBe("link");
});

test("the same letters in another order are another company", () => {
  expect(companyClues("CAF", "FAC").clues[0]?.bits).toBeLessThan(0);
});
