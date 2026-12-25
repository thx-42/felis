import { expect, test } from "vitest";
import { successive } from "./successive.ts";

test("a move is told from two addresses in use at once", () => {
  const old = ["2011-01-02", "2012-04-01", "2013-07-01", "2015-03-06"];
  const recent = ["2025-01-10", "2015-05-04", "2024-04-22"];
  expect(successive([recent, old])).toBe(true);
  // One old certificate copied in 2024.
  expect(successive([[...old, "2024-02-13"], recent])).toBe(true);
  expect(successive([["2015-01-01", "2025-06-01"], recent])).toBe(false);
  expect(successive([["2025-01-10"], ["2025-01-10"]])).toBe(false);
  expect(successive([old, []])).toBe(false);
});
