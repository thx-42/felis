import { describe, expect, it } from "vitest";
import {
  compactTokens,
  dollars,
  estimateDollars,
  fieldText,
  parseGigabytes,
  parseWhole,
} from "./limits-model.ts";
import { limitedTotals } from "./resources-model.ts";

const gib = 1024 ** 3;

const usage = {
  providerId: "p",
  monthlyTokenCap: 4_000_000,
  inputPricePerMillion: 2,
  outputPricePerMillion: 10,
  inputTokens: 1_500_000,
  outputTokens: 300_000,
};

describe("limit fields", () => {
  it("reads empty as no limit and refuses what is not a positive amount", () => {
    expect(parseGigabytes("")).toBeNull();
    expect(parseGigabytes("1,5")).toBe(1.5 * gib);
    expect(parseGigabytes("0")).toBeUndefined();
    expect(parseWhole("8")).toBe(8);
    expect(parseWhole("2.5")).toBeUndefined();
    expect(parseWhole("abc")).toBeUndefined();
    expect(fieldText(1.5, "fr")).toBe("1,5");
    expect(fieldText(0.075, "fr")).toBe("0,075");
    expect(fieldText(null, "fr")).toBe("");
  });
});

describe("provider usage", () => {
  it("estimates the month in dollars from the prices per million tokens", () => {
    expect(estimateDollars(usage)).toBe(6);
    const unpriced = {
      ...usage,
      inputPricePerMillion: null,
      outputPricePerMillion: null,
    };
    expect(estimateDollars(unpriced)).toBeNull();
    expect(dollars(18, "en")).toBe("$18");
    expect(compactTokens(1_800_000, "en")).toBe("1.8M");
  });
});

describe("limitedTotals", () => {
  const totals = {
    on: { projects: 1, cpus: 2, memoryBytes: 4 * gib, diskBytes: 0 },
    all: { projects: 3, cpus: 8, memoryBytes: 16 * gib, diskBytes: 0 },
  };

  it("shows what is on against the limits, browsers included", () => {
    const view = {
      limits: { memoryBytes: 6 * gib, cpus: null },
      used: { memoryBytes: 5 * gib, cpus: 2 },
      canEdit: true,
    };
    const { on, all } = limitedTotals(totals, view);
    expect(on.memoryBytes).toBe(5 * gib);
    expect(all.memoryBytes).toBe(6 * gib);
    expect(all.cpus).toBe(8);
  });
});
