import { expect, test } from "vitest";
import { openField } from "./open-clues.ts";

test("a civility, a sex or a legal form ties no documents together", () => {
  expect(openField({ key: "Civilité", value: "Madame" })).toBeUndefined();
  expect(openField({ key: "Qualité", value: "Salarié" })).toBeUndefined();
  expect(openField({ key: "Forme juridique", value: "SARL" })).toBeUndefined();
  expect(
    openField({ key: "Référence dossier", value: "Zeta-4821" }),
  ).toMatchObject({
    phrase: "zeta 4821",
  });
});
