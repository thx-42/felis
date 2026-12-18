import { expect, test } from "vitest";
import { ownSpaces } from "../space/own-spaces.ts";
import { spaces } from "./space-links.tsx";

test("private and shared spaces keep the same order, then workspace tools", () => {
  const keys = spaces.map((space) => space.key);
  const own = new Set<string>(ownSpaces);
  const shared = keys.filter((key) => own.has(key));
  expect(shared).toEqual([...ownSpaces]);
  expect(keys.slice(shared.length)).toEqual(["org", "code", "artifacts"]);
  // The vault stays reachable until it moves into the library (slice 31, T7).
  expect(shared).toContain("safe");
});
