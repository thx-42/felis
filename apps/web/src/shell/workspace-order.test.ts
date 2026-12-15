import { expect, test } from "vitest";
import { moveId, orderByIds } from "./workspace-order.ts";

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

test("reorders known items and keeps unlisted newcomers last", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  expect(orderByIds(items, ["c", "a", "gone"]).map((item) => item.id)).toEqual([
    "c",
    "a",
    "b",
    "d",
  ]);
});
