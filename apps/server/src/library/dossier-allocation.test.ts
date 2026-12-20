import type { DossierEntry } from "@felis/shared";
import { expect, test } from "vitest";
import { splitCycles } from "./dossier-allocation.ts";

function ev(
  id: string,
  kind: DossierEntry["kind"],
  date: string,
  amountMinor: number | null = null,
): DossierEntry {
  return {
    id,
    kind,
    date,
    amountMinor,
    currency: amountMinor === null ? null : "EUR",
    issuer: "Maison Indigo",
    reference: "DEV-987",
    evidence: id,
    confidence: 100,
    confirmed: true,
    path: `${id}.txt`,
  };
}

const ids = (cycles: DossierEntry[][]) =>
  cycles.map((cycle) => cycle.map((e) => e.id));

test("a payment of the exact amount settles that invoice, others go to the oldest", () => {
  const cycles = splitCycles([
    ev("f1", "invoice", "2026-01-01", 100_000),
    ev("f2", "invoice", "2026-02-01", 30_000),
    ev("r1", "received", "2026-01-03"),
    ev("r2", "received", "2026-02-02"),
    ev("p-exact", "payment", "2026-02-10", 30_000),
    ev("p-part1", "payment", "2026-03-01", 60_000),
    ev("p-part2", "payment", "2026-03-20", 40_000),
  ]);
  expect(ids(cycles)).toEqual([
    ["f1", "r1", "p-part2"],
    ["f2", "r2", "p-exact"],
  ]);
});

test("a payment beyond what is due, or without amount, leaves the dossier whole", () => {
  const over = [
    ev("f1", "invoice", "2026-01-01", 10_000),
    ev("f2", "invoice", "2026-01-02", 10_000),
    ev("p", "payment", "2026-01-10", 30_000),
  ];
  expect(splitCycles(over)).toEqual([over]);
  const blind = [...over.slice(0, 2), ev("p", "payment", "2026-01-10")];
  expect(splitCycles(blind)).toEqual([blind]);
});

test("steps that do not match the invoices one for one stay unknown", () => {
  const cycles = splitCycles([
    ev("f1", "invoice", "2026-01-01", 10_000),
    ev("f2", "invoice", "2026-01-05", 10_000),
    ev("ok", "approved", "2026-01-08"),
  ]);
  expect(ids(cycles)).toEqual([["f1"], ["f2"]]);
});
