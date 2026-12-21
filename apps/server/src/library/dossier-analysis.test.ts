import {
  type DossierEntry,
  dossierEntrySchema,
  dossierEventSchema,
  dossierReportSchema,
} from "@felis/shared";
import { expect, test } from "vitest";
import { dossierReport } from "./dossier-analysis.ts";

const TODAY = "2026-04-30";
const ISSUER = "Bâtir Pro";
const REFERENCE = "CHANTIER-2021-07";
type Report = ReturnType<typeof dossierReport>;
function ev(
  id: string,
  kind: DossierEntry["kind"],
  date: string,
  amount: number | null = null,
  currency: string | null = null,
  rest: Partial<DossierEntry> = {},
): DossierEntry {
  return {
    id,
    path: `${id}.pdf`,
    kind,
    date,
    issuer: ISSUER,
    reference: REFERENCE,
    amountMinor: amount,
    currency,
    evidence: `Extract ${id}`,
    confidence: 90,
    confirmed: true,
    ...rest,
  };
}
function addDays(date: string, days: number): string {
  const start = Date.parse(`${date}T00:00:00Z`);
  return new Date(start + days * 86_400_000).toISOString().slice(0, 10);
}
function referencePieces(): DossierEntry[] {
  return [
    ev("devis", "quote", "2021-03-01", 950_000, "EUR"),
    ev("contrat", "contract", "2021-04-15", 1_000_000, "EUR"),
    ev("avenant", "amendment", "2022-03-01", 200_000, "EUR"),
    ev("scan", "invoice", "2022-04-01", 500_000, "EUR", {
      evidence: "Facture F1 5 000,00 EUR",
    }),
    ev("mail", "invoice", "2022-04-01", 500_000, "EUR", {
      path: "facture-1-courriel.pdf",
      evidence: "Facture F1 5 000,00  EUR",
    }),
    ev("facture-2", "invoice", "2022-09-01", 700_000, "EUR"),
    ev("avoir", "credit", "2022-09-15", 50_000, "EUR"),
    ev("reglement-1", "payment", "2022-04-20", 500_000, "EUR"),
    ev("reglement-2", "payment", "2022-10-05", 400_000, "EUR"),
    ev("autre", "invoice", "2023-05-12", 120_000, "EUR", {
      issuer: "Autre Fournisseur",
    }),
    ev("annexe", "delivery", "2026-01-15"),
    ev("homonyme", "invoice", "2025-02-10", 90_000, "EUR", {
      reference: "CHANTIER-2023-02",
    }),
  ];
}
function completedDossier(
  reference: string,
  start: string,
  duration: number,
): DossierEntry[] {
  const stages: [DossierEntry["kind"], number][] = [
    ["received", 0],
    ["complete", 1],
    ["requested", 1],
    ["approved", 1],
  ];
  return [
    ev(`${reference}-invoice`, "invoice", start, 100_000, "EUR", { reference }),
    ...stages.map(([kind, offset]) =>
      ev(`${reference}-${kind}`, kind, addDays(start, offset), null, null, {
        reference,
      }),
    ),
    ev(
      `${reference}-payment`,
      "payment",
      addDays(start, duration),
      100_000,
      "EUR",
      { reference },
    ),
  ];
}
function anomalyFixture(): DossierEntry[] {
  const reference = "ANOMALIES";
  return [
    ev("inv", "invoice", "2026-03-01", 100_000, "EUR", { reference }),
    ev("inv-no-amount", "invoice", "2026-03-02", null, "EUR", { reference }),
    ev("pay-no-currency", "payment", "2026-03-03", 10_000, null, { reference }),
    ev("credit", "credit", "2026-03-04", 150_000, "EUR", { reference }),
    ev("payment-usd", "payment", "2026-02-28", 20_000, "USD", { reference }),
    ev("approved-early", "approved", "2026-03-02", null, null, { reference }),
    ev("requested-late", "requested", "2026-03-03", null, null, { reference }),
    ev("future", "invoice", "2026-05-01", 10_000, "EUR", {
      reference: "FUTURE-ANOMALY",
    }),
  ];
}

function dossierOf(report: Report, issuer: string, reference: string) {
  const dossier = report.dossiers.find(
    (one) => one.issuer === issuer && one.reference === reference,
  );
  expect(dossier).toBeDefined();
  return dossier;
}

function balanceRows(dossier: Report["dossiers"][number] | undefined) {
  return dossier?.balances.map((balance) => Object.values(balance));
}

function metricRows(report: Report) {
  return report.metrics.map((metric) => Object.values(metric));
}

function anomalyKinds(report: Report, dossierId: string) {
  return report.anomalies
    .filter((anomaly) => anomaly.dossierId === dossierId)
    .map((anomaly) => anomaly.kind);
}

test("dossier event schema accepts every kind and rejects malformed values", () => {
  const kinds =
    "quote contract amendment invoice credit payment received complete requested approved rework delivery".split(
      " ",
    );
  const entry = ev("e1", "invoice", "2026-03-15", 1250, "EUR", {
    evidence: "Facture 12,50 EUR",
    confidence: 87,
  });
  for (const kind of kinds) {
    expect(dossierEventSchema.safeParse({ ...entry, kind }).success).toBe(true);
  }
  expect(dossierEntrySchema.parse(entry)).toMatchObject(entry);
  expect(
    dossierEventSchema.safeParse({
      ...entry,
      amountMinor: null,
      currency: null,
    }).success,
  ).toBe(true);
  const invalid = [
    { date: "2026-02-30" },
    { amountMinor: 0 },
    { amountMinor: 12.5 },
    { amountMinor: Number.MAX_SAFE_INTEGER + 1 },
    { currency: "eur" },
    { currency: "EURO" },
    { evidence: "x".repeat(301) },
    { evidence: "" },
    { confidence: 101 },
    { kind: "receipt" },
  ];
  for (const patch of invalid) {
    expect(dossierEntrySchema.safeParse({ ...entry, ...patch }).success).toBe(
      false,
    );
  }
});

test("reconstructs the five-year dossier with duplicate proof and exact balance", () => {
  const report = dossierReport(referencePieces(), TODAY);
  expect(dossierReportSchema.parse(report)).toEqual(report);
  expect(report.dossiers).toHaveLength(3);
  const dossier = dossierOf(report, ISSUER, REFERENCE);
  expect(balanceRows(dossier)).toEqual([
    ["EUR", 1_200_000, 50_000, 900_000, 250_000],
  ]);
  const paths = report.dossiers.flatMap((one) =>
    one.events.map((event) => event.path),
  );
  expect(new Set(paths).size).toBe(12);
  const proofs = dossier?.events.filter((event) =>
    ["scan", "mail"].includes(event.id),
  );
  expect(proofs?.map((event) => event.evidence)).toEqual([
    "Facture F1 5 000,00 EUR",
    "Facture F1 5 000,00  EUR",
  ]);
  expect(dossier?.events.find((event) => event.id === "annexe")?.kind).toBe(
    "delivery",
  );
  const duplicate = report.anomalies.find((a) => a.kind === "duplicate");
  expect(duplicate?.eventIds).toEqual(["mail", "scan"]);
  expect(
    balanceRows(dossierOf(report, "Autre Fournisseur", REFERENCE)),
  ).toEqual([["EUR", 120_000, 0, 0, 120_000]]);
  expect(balanceRows(dossierOf(report, ISSUER, "CHANTIER-2023-02"))).toEqual([
    ["EUR", 90_000, 0, 0, 90_000],
  ]);
  expect(metricRows(report)).toEqual([
    ["2022-04-01", "2022-04-30", 1, 0, 1, null, null],
    ["2022-09-01", "2022-09-30", 1, 0, 1, null, null],
    ["2023-05-01", "2023-05-31", 1, 0, 1, null, null],
    ["2025-02-01", "2025-02-28", 1, 0, 1, null, null],
  ]);
});

test("shows 6 500 without the last payment and recomputes when a credit leaves or returns", () => {
  const entries = referencePieces();
  const withoutLastPayment = entries.map((entry) =>
    entry.id === "reglement-2" ? { ...entry, confirmed: false } : entry,
  );
  expect(
    balanceRows(
      dossierOf(dossierReport(withoutLastPayment, TODAY), ISSUER, REFERENCE),
    ),
  ).toEqual([["EUR", 1_200_000, 50_000, 500_000, 650_000]]);
  const withoutCredit = entries.filter((entry) => entry.id !== "avoir");
  expect(
    balanceRows(
      dossierOf(dossierReport(withoutCredit, TODAY), ISSUER, REFERENCE),
    ),
  ).toEqual([["EUR", 1_200_000, 0, 900_000, 300_000]]);
  expect(
    balanceRows(dossierOf(dossierReport(entries, TODAY), ISSUER, REFERENCE)),
  ).toEqual([["EUR", 1_200_000, 50_000, 900_000, 250_000]]);
});

test("ignores an unconfirmed invoice for amounts but keeps its proof", () => {
  const extra = ev("non-confirmee", "invoice", "2025-06-01", 999_000, "EUR", {
    confirmed: false,
    evidence: "Proposition non confirmée",
  });
  const report = dossierReport([...referencePieces(), extra], TODAY);
  const dossier = dossierOf(report, ISSUER, REFERENCE);
  expect(balanceRows(dossier)).toEqual([
    ["EUR", 1_200_000, 50_000, 900_000, 250_000],
  ]);
  expect(
    dossier?.events.find((event) => event.id === "non-confirmee"),
  ).toMatchObject({ confirmed: false, evidence: "Proposition non confirmée" });
});

test("computes monthly cycle metrics across complete, open, missing and future dossiers", () => {
  const entries = [
    ...([2, 4, 6, 8] as const).flatMap((duration, index) =>
      completedDossier(`MARCH-${index}`, "2026-03-01", duration),
    ),
    ...completedDossier("APRIL", "2026-04-10", 10),
    ev("open-invoice", "invoice", "2026-03-04", 100_000, "EUR", {
      reference: "OPEN",
    }),
    ev("open-received", "received", "2026-03-04", null, null, {
      reference: "OPEN",
    }),
    ev("missing-invoice", "invoice", "2026-03-05", 100_000, "EUR", {
      reference: "MISSING",
    }),
    ev("may-invoice", "invoice", "2026-05-10", 100_000, "EUR", {
      reference: "FUTURE",
    }),
    ev("unconfirmed", "invoice", "2026-03-06", 100_000, "EUR", {
      reference: "UNCONFIRMED",
      confirmed: false,
    }),
  ];
  const report = dossierReport(entries, TODAY);
  expect(metricRows(report)).toEqual([
    ["2026-03-01", "2026-03-31", 6, 1, 1, 5, 8],
    ["2026-04-01", "2026-04-30", 1, 0, 0, 10, 10],
  ]);
  const future = dossierOf(report, ISSUER, "FUTURE");
  expect(anomalyKinds(report, future?.id ?? "")).toContain("futureDate");
});

test("reports anomalies for missing values, mixed currencies and broken chronology", () => {
  const report = dossierReport(anomalyFixture(), TODAY);
  const dossier = dossierOf(report, ISSUER, "ANOMALIES");
  expect(balanceRows(dossier)).toEqual([
    ["EUR", 100_000, 150_000, 0, -50_000],
    ["USD", 0, 0, 20_000, -20_000],
  ]);
  expect(anomalyKinds(report, dossier?.id ?? "")).toEqual(
    expect.arrayContaining([
      "missingAmount",
      "missingCurrency",
      "mixedCurrencies",
      "negativeBalance",
      "creditExceedsInvoiced",
      "missingReceipt",
      "paymentBeforeInvoice",
      "incompleteCircuit",
      "circuitOutOfOrder",
    ]),
  );
  const future = dossierOf(report, ISSUER, "FUTURE-ANOMALY");
  expect(anomalyKinds(report, future?.id ?? "")).toContain("futureDate");
});
