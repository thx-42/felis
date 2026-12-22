import type { DossierEntry } from "@felis/shared";
import { expect, test } from "vitest";
import { dossierReport } from "./dossier-analysis.ts";

const TODAY = "2026-04-30";
const ISSUER = "Bâtir Pro";

function ev(
  id: string,
  kind: DossierEntry["kind"],
  date: string,
  amountMinor: number | null = null,
  currency: string | null = null,
  rest: Partial<DossierEntry> = {},
): DossierEntry {
  return {
    id,
    path: `${id}.pdf`,
    kind,
    date,
    issuer: ISSUER,
    reference: "CYCLE",
    amountMinor,
    currency,
    evidence: id,
    confidence: 100,
    confirmed: true,
    ...rest,
  };
}

function addDays(date: string, days: number): string {
  const start = Date.parse(`${date}T00:00:00Z`);
  return new Date(start + days * 86_400_000).toISOString().slice(0, 10);
}

test("merges a financial duplicate from two sources and keeps an in-piece ambiguity visible", () => {
  const duplicateReport = dossierReport(
    [
      ev("scan-a", "invoice", "2026-01-10", 10_000, "EUR", {
        issuer: "Azur SARL",
        reference: "A-1",
        path: "scan.pdf",
        evidence: "Facture A-1 100,00 EUR",
      }),
      ev("mail-a", "invoice", "2026-01-10", 10_000, "EUR", {
        issuer: "Azur",
        reference: "A1",
        path: "mail.pdf",
        evidence: "Reçu A1 100 EUR",
      }),
    ],
    TODAY,
  );
  expect(duplicateReport.dossiers[0]?.balances).toEqual([
    {
      currency: "EUR",
      invoiced: 10_000,
      credited: 0,
      paid: 0,
      balance: 10_000,
    },
  ]);
  expect(
    duplicateReport.anomalies.find((a) => a.kind === "duplicate")?.eventIds,
  ).toEqual(["mail-a", "scan-a"]);

  const samePiece = dossierReport(
    [
      ev("inv", "invoice", "2026-01-01", 10_000, "EUR", {
        path: "invoice.pdf",
      }),
      ev("pay-1", "payment", "2026-01-05", 10_000, "EUR", {
        path: "bank.pdf",
        evidence: "Virement 1",
      }),
      ev("pay-2", "payment", "2026-01-05", 10_000, "EUR", {
        path: "bank.pdf",
        evidence: "Virement 2",
      }),
    ],
    TODAY,
  );
  expect(samePiece.dossiers[0]?.balances).toEqual([
    {
      currency: "EUR",
      invoiced: 10_000,
      credited: 0,
      paid: 20_000,
      balance: -10_000,
    },
  ]);
  expect(
    samePiece.anomalies.find((a) => a.kind === "duplicate")?.eventIds,
  ).toEqual(["pay-1", "pay-2"]);
});

test("keeps a stable dossier identity across permutation, correction and preferred source", () => {
  const first = ev("a", "invoice", "2026-01-01", 1_000, "EUR", {
    issuer: "Azur SARL",
    reference: "A-1",
    path: "scan.pdf",
  });
  const second = ev("b", "invoice", "2026-02-01", 2_000, "EUR", {
    issuer: "Azur",
    reference: "A1",
    path: "mail.pdf",
  });
  const direct = dossierReport([first, second], TODAY).dossiers[0];
  const reversed = dossierReport([second, first], TODAY).dossiers[0];
  const corrected = dossierReport(
    [
      { ...first, issuer: "AZUR", reference: "A1" },
      { ...second, path: "scan.pdf" },
    ],
    TODAY,
  ).dossiers[0];
  expect(reversed?.id).toBe(direct?.id);
  expect(corrected?.id).toBe(direct?.id);
});

test("keeps partial payments open and excludes unresolved payment discrepancies from delays", () => {
  const cycle = (amount: number, currency: string) => [
    ev("invoice", "invoice", "2026-03-01", 100_000, "EUR"),
    ev("received", "received", "2026-03-01"),
    ev("complete", "complete", "2026-03-02"),
    ev("requested", "requested", "2026-03-02"),
    ev("approved", "approved", "2026-03-03"),
    ev("payment", "payment", addDays("2026-03-01", 4), amount, currency),
  ];
  const metric = (amount: number, currency: string) =>
    Object.values(
      dossierReport(cycle(amount, currency), TODAY).metrics[0] ?? {},
    );
  expect(metric(50_000, "EUR")).toEqual([
    "2026-03-01",
    "2026-03-31",
    1,
    1,
    0,
    null,
    null,
  ]);
  for (const [amount, currency] of [
    [100_000, "USD"],
    [150_000, "EUR"],
  ] as const) {
    expect(metric(amount, currency)).toEqual([
      "2026-03-01",
      "2026-03-31",
      1,
      0,
      1,
      null,
      null,
    ]);
  }
  expect(metric(100_000, "EUR")).toEqual([
    "2026-03-01",
    "2026-03-31",
    1,
    0,
    0,
    4,
    4,
  ]);
});
