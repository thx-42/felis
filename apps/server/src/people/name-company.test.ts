import { expect, test } from "vitest";
import { normalizedPartyName } from "./name-company.ts";

test("company abbreviations are spelled out", () => {
  expect(normalizedPartyName("Ets Dupont")).toBe(
    normalizedPartyName("Établissements Dupont"),
  );
  expect(normalizedPartyName("Dupont et Cie")).toBe(
    normalizedPartyName("Dupont Compagnie"),
  );
});
