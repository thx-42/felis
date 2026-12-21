import { expect, test } from "vitest";
import { samePerson } from "./match-merge.ts";

test("readings that can be one person are one question, others are not", () => {
  expect(samePerson("DELMAS Pierre", "M. DELMAS PIERRE")).toBe(true);
  expect(samePerson("DELMAS Pierre", "P. Delmas")).toBe(true);
  expect(samePerson("DELMAS Pierre", "Mr Pierre Delmaz")).toBe(true);
  expect(samePerson("Madame Claire Delmas", "Mme DELMAS CLAIRE")).toBe(true);
  expect(samePerson("DELMAS Pierre", "Paul Delmas")).toBe(false);
  expect(samePerson("DELMAS Pierre", "Claire Delmas")).toBe(false);
  expect(samePerson("DELMAS Pierre", "Mme DELMAS")).toBe(false);
});
