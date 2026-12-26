import { expect, test } from "vitest";
import { validatePrTitle } from "./check-pr-title.ts";

test("accepts conventional PR titles matching commitlint.config.js", () => {
  expect(validatePrTitle("feat(web): add dark mode toggle")).toBeUndefined();
  expect(validatePrTitle("perf(tooling): speed up CI checks")).toBeUndefined();
  expect(validatePrTitle("fix!: drop legacy endpoint")).toBeUndefined();
  expect(validatePrTitle("chore(server,web): bump deps")).toBeUndefined();
});

test("rejects invalid types, scopes, punctuation and length", () => {
  expect(validatePrTitle("update: something")).toContain("Unknown type");
  expect(validatePrTitle("feat(unknown): something")).toContain(
    "Unknown scope",
  );
  expect(validatePrTitle("feat(web): ends with a dot.")).toContain("period");
  expect(validatePrTitle("no colon here")).toContain("must match");
  expect(validatePrTitle(`feat(web): ${"a".repeat(100)}`)).toContain(
    "at most 100",
  );
});
