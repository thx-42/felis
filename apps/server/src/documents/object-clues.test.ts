import { expect, test } from "vitest";
import { profileOf } from "../people/profile-match.ts";
import { maskFinancial, objectClues } from "./object-clues.ts";
import { freeClues, openField } from "./open-clues.ts";

test("identifiers are typed, normalized, validated and redacted", () => {
  const raw =
    "IBAN: FR14 2004 1010 0505 0001 3M02 606\nCB: 4242 4242 4242 4242\nCompte: 00001111222\nPlaque: AB-123-CD\nPuce: 250269123456789\nTicket: R-1002\nFacture: R-1002";
  const keys = objectClues(raw);
  expect(keys.size).toBe(7);
  for (const [key, value] of [
    ["IBAN", "FR1420041010050500013M02606"],
    ["CB", "4242424242424242"],
    ["immatriculation", "AB123CD"],
    ["Puce", "250269123456789"],
  ] as const) {
    const [id] = [...profileOf([{ key, value }]).values()].flatMap((set) => [
      ...set,
    ]);
    expect(keys.has(id ?? "")).toBe(true);
  }
  expect(maskFinancial(raw)).not.toMatch(/2004|4242 4242|00001111/);
  expect(JSON.stringify([...keys])).not.toContain("00001111");
  expect(
    objectClues(
      "CB: 4242 4242 4242 4243\nIBAN: FR1520041010050500013M02606\nCB: **** 4242",
    ).size,
  ).toBe(0);
});

test("keeps card IDs and postal codes intact when masking payment data", () => {
  const text = "01a2965a-f9a6-7081-bc91-1b5637f5a380 94023146 77000 MELUN";
  expect(maskFinancial(text)).toBe(text);
  expect(objectClues(text).size).toBe(0);
});

test("shared secrets, masked values and amounts do not become general clues", () => {
  for (const [key, value] of [
    ["Mot de passe", "Aster-92723"],
    ["Total", "356 EUR"],
    ["Pièce", "••••1234"],
    ["Identifiant", "{{vault:rare}}"],
  ] as const) {
    expect(openField({ key, value })).toBeUndefined();
    expect([...freeClues(`${key}: ${value}`)]).toEqual([]);
  }
});

test("a company's registration numbers are kept, a card beside them is not", () => {
  const text =
    "SIRET : 732 829 320 00074\nTVA intracommunautaire FR44732829320\nSIRET 73282932000074";
  expect(maskFinancial(text)).toBe(text);
  expect(maskFinancial("Carte 4242 4242 4242 4242")).not.toContain("4242 4242");
  expect(maskFinancial("SIRET\n4242424242424242")).not.toContain("4242424242");
  expect(maskFinancial("RCS Lyon, compte 4242424242424242")).toContain("••••");
});
