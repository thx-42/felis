import { expect, test } from "vitest";
import { isForeignScript, sameAcrossScripts } from "./name-script.ts";

test("a name in another script is the same word as its romanisation", () => {
  expect(sameAcrossScripts("محمد", "mohamed")).toBe(true);
  expect(sameAcrossScripts("александр", "aleksandr")).toBe(true);
  expect(sameAcrossScripts("محمد", "karim")).toBe(false);
  expect(sameAcrossScripts("martin", "marten")).toBe(false);
  expect(isForeignScript("العلوي")).toBe(true);
  expect(isForeignScript("müller")).toBe(false);
});
