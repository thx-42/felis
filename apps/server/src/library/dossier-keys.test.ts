import type { DossierEntry } from "@felis/shared";
import { expect, test } from "vitest";
import { dossierReport } from "./dossier-analysis.ts";

function ev(id: string, issuer: string, reference: string): DossierEntry {
  return {
    id,
    kind: "invoice",
    date: "2026-01-01",
    amountMinor: 1_000 * (id.length + 1),
    currency: "EUR",
    issuer,
    reference,
    evidence: id,
    confidence: 100,
    confirmed: true,
    path: `${id}.txt`,
  };
}

test("a reference and an issuer written differently land in one dossier", () => {
  const report = dossierReport(
    [
      ev("a", "Maison Indigo", "DEV-987"),
      ev("bb", "MAISON INDIGO SARL", "N° DEV 987"),
      ev("ccc", "Maison Indigo", "dev987"),
      ev("dddd", "Maison Indigo", "DEV-988"),
      ev("eeeee", "Maison Ocre", "DEV-987"),
    ],
    "2026-02-01",
  );
  expect(
    report.dossiers.map((d) => [d.reference, d.events.map((e) => e.id)]),
  ).toEqual([
    ["DEV-987", ["a", "bb", "ccc"]],
    ["DEV-988", ["dddd"]],
    ["DEV-987", ["eeeee"]],
  ]);
});
