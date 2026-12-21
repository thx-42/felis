import type { DossierEntry } from "@felis/shared";
import { expect, test } from "vitest";
import { cycleCohorts } from "./cycle-stages.ts";
import { dossierReport } from "./dossier-analysis.ts";

const TODAY = "2026-04-30";

function stagesOf(comparison: ReturnType<typeof cycleCohorts>["comparison"]) {
  return "stages" in comparison ? comparison.stages : comparison.after.stages;
}

test("counts rework once per cycle when paired and once at dossier level when ambiguous", () => {
  const item = (
    id: string,
    kind: DossierEntry["kind"],
    date: string,
    amountMinor: number | null = null,
  ): DossierEntry => ({
    id,
    kind,
    date,
    amountMinor,
    currency: amountMinor === null ? null : "EUR",
    issuer: "Supplier",
    reference: "PO-1",
    evidence: id,
    confidence: 100,
    confirmed: true,
    path: `${id}.pdf`,
  });
  const paired = dossierReport(
    [
      item("f1", "invoice", "2026-02-01", 10_000),
      item("f2", "invoice", "2026-03-01", 20_000),
      item("r1", "rework", "2026-02-02"),
      item("r2", "rework", "2026-03-02"),
    ],
    TODAY,
  );
  expect(cycleCohorts(paired.dossiers, {}, TODAY).comparison).toMatchObject({
    count: 2,
    reworked: 2,
  });
  const ambiguous = dossierReport(
    [
      item("f1", "invoice", "2026-02-01", 10_000),
      item("f2", "invoice", "2026-03-01", 20_000),
      item("r1", "rework", "2026-02-02"),
    ],
    TODAY,
  );
  expect(cycleCohorts(ambiguous.dossiers, {}, TODAY).comparison).toMatchObject({
    count: 2,
    reworked: 1,
  });
  const twiceOnOne = dossierReport(
    [
      item("f1", "invoice", "2026-02-01", 10_000),
      item("r1", "rework", "2026-02-02"),
      item("r2", "rework", "2026-03-02"),
    ],
    TODAY,
  );
  expect(cycleCohorts(twiceOnOne.dossiers, {}, TODAY).comparison).toMatchObject(
    { count: 1, reworked: 1 },
  );
});

test("excludes partial, mismatched and overpaid settlements from stage delays", () => {
  const single = (amount: number, currency: string) => {
    const entries: DossierEntry[] = [
      {
        id: "invoice",
        kind: "invoice",
        date: "2026-03-01",
        amountMinor: 100_000,
        currency: "EUR",
        issuer: "Supplier",
        reference: "PO-2",
        evidence: "invoice",
        confidence: 100,
        confirmed: true,
        path: "invoice.pdf",
      },
      {
        id: "payment",
        kind: "payment",
        date: "2026-03-05",
        amountMinor: amount,
        currency,
        issuer: "Supplier",
        reference: "PO-2",
        evidence: "payment",
        confidence: 100,
        confirmed: true,
        path: "payment.pdf",
      },
      ...(["received", "complete", "requested", "approved"] as const).map(
        (kind, index): DossierEntry => ({
          id: kind,
          kind,
          date: `2026-03-0${index + 1}`,
          amountMinor: null,
          currency: null,
          issuer: "Supplier",
          reference: "PO-2",
          evidence: kind,
          confidence: 100,
          confirmed: true,
          path: "steps.pdf",
        }),
      ),
    ];
    return dossierReport(entries, TODAY).dossiers;
  };
  const partial = stagesOf(
    cycleCohorts(single(50_000, "EUR"), {}, TODAY).comparison,
  );
  expect(partial[0]).toMatchObject({ measured: 1, missing: 0 });
  expect(partial[3]).toMatchObject({
    measured: 0,
    missing: 0,
    unobserved: 1,
    medianDays: null,
  });
  for (const [amount, currency] of [
    [100_000, "USD"],
    [150_000, "EUR"],
  ] as const) {
    const broken = stagesOf(
      cycleCohorts(single(amount, currency), {}, TODAY).comparison,
    );
    for (const step of broken) {
      expect(step).toMatchObject({ measured: 0, missing: 1, medianDays: null });
    }
  }
});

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
