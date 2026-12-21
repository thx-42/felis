import type { DossierEntry } from "@felis/shared";
import { expect, test } from "vitest";
import { splitCycles, splitDossierCycles } from "./dossier-allocation.ts";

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

test("an advance before every invoice stays unresolved instead of paying the first invoice", () => {
  const entries = [
    ev("f1", "invoice", "2026-02-01", 10_000),
    ev("f2", "invoice", "2026-03-01", 10_000),
    ev("advance", "payment", "2026-01-15", 10_000),
  ];
  const split = splitDossierCycles(entries);
  expect(split.cycles).toHaveLength(1);
  expect(split.cycles[0]?.settlement).toBe("unresolved");
  expect(splitCycles(entries)).toEqual([entries]);
});

test("distinguishes an explicit reference from an assumed amount allocation", () => {
  const explicit = splitDossierCycles([
    ev("f1", "invoice", "2026-02-01", 10_000),
    ev("received", "received", "2026-02-01"),
    ev("payment", "payment", "2026-02-05", 10_000),
  ]);
  expect(explicit.cycles.map((cycle) => cycle.settlement)).toEqual([
    "explicit",
  ]);
  expect(ids([explicit.cycles[0]?.events ?? []])).toEqual([
    ["f1", "received", "payment"],
  ]);
  const assumed = splitDossierCycles([
    ev("f1", "invoice", "2026-02-01", 10_000),
    ev("f2", "invoice", "2026-03-01", 10_000),
    ev("payment", "payment", "2026-03-05", 10_000),
  ]);
  expect(assumed.cycles.map((cycle) => cycle.settlement)).toEqual([
    "assumed",
    "open",
  ]);
});

test("distributes rework and delivery when paired, otherwise keeps them shared at dossier level", () => {
  const paired = splitDossierCycles([
    ev("f1", "invoice", "2026-02-01", 10_000),
    ev("f2", "invoice", "2026-03-01", 20_000),
    ev("rework-1", "rework", "2026-02-02"),
    ev("rework-2", "rework", "2026-03-02"),
    ev("delivery-1", "delivery", "2026-02-03"),
    ev("delivery-2", "delivery", "2026-03-03"),
  ]);
  expect(ids(paired.cycles.map((cycle) => cycle.events))).toEqual([
    ["f1", "rework-1", "delivery-1"],
    ["f2", "rework-2", "delivery-2"],
  ]);
  expect(paired.shared).toEqual([]);
  const shared = splitDossierCycles([
    ev("f1", "invoice", "2026-02-01", 10_000),
    ev("f2", "invoice", "2026-03-01", 20_000),
    ev("rework-1", "rework", "2026-02-02"),
  ]);
  expect(ids(shared.cycles.map((cycle) => cycle.events))).toEqual([
    ["f1"],
    ["f2"],
  ]);
  expect(shared.shared.map((entry) => entry.id)).toEqual(["rework-1"]);
});

test("keeps a partial payment out of the settled cycle", () => {
  const split = splitDossierCycles([
    ev("f1", "invoice", "2026-02-01", 10_000),
    ev("received", "received", "2026-02-01"),
    ev("payment", "payment", "2026-02-05", 4_000),
  ]);
  expect(split.cycles[0]?.settlement).toBe("open");
  expect(split.cycles[0]?.events.map((entry) => entry.id)).toEqual([
    "f1",
    "received",
  ]);
});

test("steps that do not match the invoices one for one stay unknown", () => {
  const cycles = splitCycles([
    ev("f1", "invoice", "2026-01-01", 10_000),
    ev("f2", "invoice", "2026-01-05", 10_000),
    ev("ok", "approved", "2026-01-08"),
  ]);
  expect(ids(cycles)).toEqual([["f1"], ["f2"]]);
});

test("an early installment cannot turn into a proven settlement", () => {
  const split = splitDossierCycles([
    ev("i", "invoice", "2026-02-01", 100),
    ev("a", "payment", "2026-01-15", 50),
    ev("b", "payment", "2026-02-02", 50),
  ]);
  expect(split.cycles[0]?.settlement).toBe("unresolved");
});
