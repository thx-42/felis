import { expect, test } from "vitest";
import { resolvedRelations } from "./relations.ts";

const relation = (party: string, cardId = "card-1") => ({
  party,
  cardId,
  relation: "client",
  evidence: "header",
  confidence: 80,
});

test("old relations resolve a normalized unique party name case-insensitively", () => {
  const resolved = resolvedRelations(
    [relation("  helene   DURAND ")],
    [{ name: "Hélène Durand" }],
    [new Set()],
  );
  expect(resolved).toEqual([
    { ...relation("  helene   DURAND "), party: "Hélène Durand", partyId: 1 },
  ]);
});

test("old relations abstain when several parties share the normalized name", () => {
  const resolved = resolvedRelations(
    [relation("Hélène Durand")],
    [{ name: "Hélène Durand" }, { name: "HELENE   durand" }],
    [new Set(), new Set()],
  );
  expect(resolved).toEqual([]);
});

test("a relation naming a card already linked to its party is dropped", () => {
  const resolved = resolvedRelations(
    [relation("Hélène Durand", "card-1")],
    [{ name: "Hélène Durand" }],
    [new Set(["card-1"])],
  );
  expect(resolved).toEqual([]);
});
