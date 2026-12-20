import { expect, test } from "vitest";
import { ownSpaces } from "../space/own-spaces.ts";
import { phoneTiles, spaces, visibleSpaces } from "./space-links.tsx";

test("private and shared spaces keep the same order, then workspace tools", () => {
  const keys = spaces.map((space) => space.key);
  const own = new Set<string>(ownSpaces);
  const shared = keys.filter((key) => own.has(key));
  expect(shared).toEqual([...ownSpaces]);
  expect(keys.slice(shared.length)).toEqual([
    "org",
    "code",
    "artifacts",
    "safe",
  ]);
  expect(keys).toHaveLength(8);
});

test("the vault stays reachable when the library is hidden", () => {
  const shown = (hidden: string[]) =>
    visibleSpaces(undefined, hidden).map((space) => space.key);
  expect(shown([])).toContain("safe");
  expect(shown(["safe"])).not.toContain("safe");
  expect(shown(["library"]).filter((key) => key === "safe")).toHaveLength(1);
  expect(
    visibleSpaces(["library"], ["library"]).map((space) => space.key),
  ).toEqual(["safe"]);
  expect(
    visibleSpaces(["library"], []).map((space) => space.key),
  ).not.toContain("safe");
});

test("phone shortcuts keep all other destinations in More", () => {
  const { tiles, rest } = phoneTiles(visibleSpaces(undefined, []));
  expect(tiles.map((item) => item.key)).toEqual([
    "agenda",
    "library",
    "artifacts",
  ]);
  expect(rest.map((item) => item.key)).toEqual([
    "tasks",
    "workflows",
    "org",
    "code",
    "safe",
  ]);
  expect(
    phoneTiles(visibleSpaces(undefined, ["library"])).tiles.map(
      (item) => item.key,
    ),
  ).toContain("safe");
});
