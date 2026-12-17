import { describe, expect, it } from "vitest";
import {
  dealDesign,
  dealText,
  designMoves,
  designSets,
} from "./design-deal.ts";

describe("dealDesign", () => {
  it("deals the set at the picked index, wrapping past the end", () => {
    expect(dealDesign(() => 2)).toBe(designSets[2]);
    expect(dealDesign(() => designSets.length + 1)).toBe(designSets[1]);
  });

  it("varies across deals", () => {
    const seen = new Set(Array.from({ length: 60 }, () => dealDesign()));
    expect(seen.size).toBeGreaterThan(3);
  });

  it("writes every set and move into the agent's language", () => {
    for (const move of designMoves) {
      const dealt = { ...designSets[0], move } as (typeof designSets)[0];
      const fr = dealText("fr", dealt);
      expect(fr).toContain(dealt.display);
      expect(fr).toContain(dealt.accent);
      expect(fr).not.toContain("designMoves");
      expect(dealText("ja", dealt)).not.toBe(fr);
    }
  });
});
