import { expect, test } from "vitest";
import { bestPairs } from "./name-pairs.ts";

test("German umlauts written with e are the same word", () => {
  expect(bestPairs(["mueller"], ["muller"], false)[0]?.tier).toBe("variant");
  expect(bestPairs(["juergen"], ["jurgen"], false)[0]?.tier).toBe("variant");
});
