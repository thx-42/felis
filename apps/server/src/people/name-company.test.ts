import { expect, test } from "vitest";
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
