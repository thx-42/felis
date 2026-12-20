import type { DossierEntry } from "@felis/shared";
import { expect, test } from "vitest";
import { cycleCohorts } from "./cycle-stages.ts";
import { dossierReport } from "./dossier-analysis.ts";

test("each bill is its own cycle, unpaired steps stay unknown and unsafe totals never reach the user", () => {
  const date = "2026-02-01";
  const steps = [
    "invoice",
    "invoice",
    "received",
    "complete",
    "requested",
    "approved",
    "payment",
  ] as const;
  const items: DossierEntry[] = steps.map((kind, i) => ({
    kind,
    date,
    id: String(i),
    issuer: i ? "Supplier" : "SUPPLIER",
    reference: "PO 1",
    evidence: String(i),
    amountMinor: Number.MAX_SAFE_INTEGER,
    currency: "EUR",
    confidence: 100,
    confirmed: true,
    path: "bill",
  }));
  const report = dossierReport(items, date);
  expect(report.dossiers).toHaveLength(1);
  expect(report.dossiers[0]?.balances).toEqual([]);
  expect(report.anomalies.map((a) => a.kind)).toContain("amountOverflow");
  expect(report.metrics[0]).toMatchObject({ missing: 2, medianDays: null });
  expect(cycleCohorts(report.dossiers, {}, date).comparison).toMatchObject({
    stages: Array(4).fill({ missing: 2, measured: 0 }),
  });
});
