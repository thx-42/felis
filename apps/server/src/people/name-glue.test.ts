import { expect, test } from "vitest";
import { splitGlued } from "./name-glue.ts";
import { bestPairs } from "./name-pairs.ts";

test("a glued prefix is split when the other side writes it apart", () => {
  expect(splitGlued(["benmartin"], ["martin", "ben"])).toEqual([
    "ben",
    "martin",
  ]);
  expect(splitGlued(["benali"], ["ali"])).toEqual(["benali"]);
});

test("« Ben MARTIN » pairs with « MARTIN Ben »", () => {
  const right = ["martin", "ben"];
  const left = splitGlued(["benmartin"], right);
  expect(bestPairs(left, right, true).map((pair) => pair.tier)).toEqual([
    "exact",
    "exact",
  ]);
});
