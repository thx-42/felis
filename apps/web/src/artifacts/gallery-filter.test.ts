import { expect, test } from "vitest";
import { galleryFilters, matchesFilter } from "./gallery-filter.ts";

test("each creation shows under all and one other chip", () => {
  const shown = (kind: "app" | "design", document: boolean) =>
    galleryFilters.filter((name) => matchesFilter(name, { kind, document }));
  expect(shown("app", false)).toEqual(["all", "apps"]);
  expect(shown("design", false)).toEqual(["all", "designs"]);
  expect(shown("design", true)).toEqual(["all", "documents"]);
});
