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
