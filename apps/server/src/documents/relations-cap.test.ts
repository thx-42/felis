import { expect, test } from "vitest";
import { strongest } from "./relations.ts";

const relation = (party: string, cardId: string, confidence: number) => ({
  party,
  cardId,
  relation: "co-owner",
  evidence: "list",
  confidence,
});

test("a party tied to many cards keeps only its two strongest relations", () => {
  const kept = strongest([
    relation("Monsieur André", "a", 62),
    relation("Monsieur André", "b", 90),
    relation("Monsieur André", "c", 75),
    relation("Mme Perrin", "a", 65),
  ]);
  expect(kept.map((item) => `${item.party}:${item.cardId}`).sort()).toEqual([
    "Mme Perrin:a",
    "Monsieur André:b",
    "Monsieur André:c",
  ]);
});
