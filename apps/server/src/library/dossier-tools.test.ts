import type { DossierEntry } from "@felis/shared";
import { expect, test } from "vitest";
import { type DossierFilter, dossierView } from "./dossier-tools.ts";

const filters: DossierFilter = {
  offset: 0,
  limit: 50,
};

function ev(
  id: string,
  kind: DossierEntry["kind"],
  date: string,
  amountMinor: number | null = null,
  currency: string | null = null,
): DossierEntry {
  return {
    id,
    kind,
    date,
    amountMinor,
    currency,
    issuer: "Azur",
    reference: "A-1",
    evidence: id,
    confidence: 100,
    confirmed: true,
    path: `${id}.pdf`,
  };
}

test("shows February movements with the January invoice and a zero dossier balance", () => {
  const entries = [
    ev("invoice", "invoice", "2026-01-10", 10_000, "EUR"),
    ev("payment", "payment", "2026-02-05", 10_000, "EUR"),
  ];
  const timeline = dossierView(
    entries,
    "dossier_timeline",
    { ...filters, from: "2026-02-01", to: "2026-02-28" },
    "2026-02-28",
  );
  expect(timeline.total).toBe(1);
  expect(timeline.items).toHaveLength(1);
  expect(timeline.items[0]).toMatchObject({
    balances: [{ currency: "EUR", invoiced: 10_000, paid: 10_000, balance: 0 }],
    event: { id: "payment" },
  });
  const query = dossierView(
    entries,
    "query_events",
    { ...filters, from: "2026-02-01", to: "2026-02-28" },
    "2026-02-28",
  );
  expect(query.total).toBe(1);
  expect(query.items).toMatchObject([{ id: "payment" }]);
});

test("keeps the requested knowledge date as the analysis bound", () => {
  const entries = [
    ev("invoice", "invoice", "2026-01-10", 10_000, "EUR"),
    ev("received", "received", "2026-01-10"),
    ev("payment", "payment", "2026-02-05", 10_000, "EUR"),
    ev("later", "invoice", "2026-03-01", 5_000, "EUR"),
  ];
  const metrics = dossierView(
    entries,
    "cycle_metrics",
    { ...filters, knownAt: "2026-01-31" },
    "2026-01-31",
  );
  expect(metrics.comparison).toMatchObject({ count: 1 });
  expect(metrics.items).toEqual([
    expect.objectContaining({ count: 1, open: 1, missing: 0 }),
  ]);
  const anomalies = dossierView(
    entries,
    "list_anomalies",
    { ...filters, knownAt: "2026-01-31" },
    "2026-01-31",
  );
  const kinds = (anomalies.items as { kind: string }[]).map((one) => one.kind);
  expect(kinds).toContain("futureDate");
});

test("monthly metrics retain ambiguous allocations after cohort selection", () => {
  const events = [
    ev("first", "invoice", "2026-01-01", 100, "EUR"),
    ev("second", "invoice", "2026-01-02", 200, "EUR"),
    ev("paid", "payment", "2026-01-10", 100, "EUR"),
  ];
  for (const kind of [
    "received",
    "complete",
    "requested",
    "approved",
  ] as const) {
    for (const day of ["03", "04"])
      events.push(ev(`${kind}${day}`, kind, `2026-01-${day}`));
  }
  expect(
    dossierView(events, "cycle_metrics", filters, "2026-02-01").items,
  ).toMatchObject([{ missing: 1, open: 1, medianDays: null }]);
});
