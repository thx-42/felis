import { expect, test } from "vitest";
import { moveId } from "./workspace-order.ts";

test("puts a dragged workspace where it was dropped, up or down", () => {
  const ids = ["maison", "boulot", "club", "asso"];
  expect(moveId(ids, "asso", "boulot")).toEqual([
    "maison",
    "asso",
    "boulot",
    "club",
  ]);
  expect(moveId(ids, "maison", "club")).toEqual([
    "boulot",
    "club",
    "maison",
    "asso",
  ]);
  expect(moveId(ids, "maison", "gone")).toEqual(ids);
});
