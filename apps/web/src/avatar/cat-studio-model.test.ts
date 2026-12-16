import { describe, expect, it } from "vitest";
import { catPresets, studioOptions } from "./cat-studio-model.ts";

describe("cat studio options", () => {
  it("offers six complete starting looks", () => {
    expect(catPresets.map(({ name }) => name)).toEqual([
      "biscuit",
      "midnight",
      "mocha",
      "mist",
      "lilac",
      "mint",
    ]);
    expect(
      catPresets.every(({ appearance }) => appearance.style === "classic"),
    ).toBe(true);
  });

  it("keeps every expression and eye colour available in the studio", () => {
    expect(studioOptions.mood).toHaveLength(10);
    expect(studioOptions.eyes).toHaveLength(6);
  });
});
