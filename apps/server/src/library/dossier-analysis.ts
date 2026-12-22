import type { DossierEntry, DossierReport } from "@felis/shared";
import { dedupeConfirmed } from "./dossier-facts.ts";
import { issuerKey, referenceKey } from "./dossier-keys.ts";
import { dossierMetrics, type MeasuredDossier } from "./dossier-metrics.ts";

type Balance = DossierReport["dossiers"][number]["balances"][number];
type Anomaly = DossierReport["anomalies"][number];

type Grouped = {
  issuer: string;
  reference: string;
  entries: { entry: DossierEntry; index: number }[];
};

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function flag(
  anomalies: Anomaly[],
  dossierId: string,
  kind: string,
  eventIds: string[],
): void {
  anomalies.push({ dossierId, kind, eventIds });
}

function dossierIdOf(issuer: string, reference: string): string {
  return `dossier:${JSON.stringify([issuerKey(issuer), referenceKey(reference)])}`;
}

function groupSortKey(group: Grouped): string {
  return JSON.stringify([
    issuerKey(group.issuer),
    referenceKey(group.reference),
  ]);
}

function groupEntries(entries: readonly DossierEntry[]): Grouped[] {
  const groups = new Map<string, Grouped>();
  entries.forEach((entry, index) => {
    const key = JSON.stringify([
      issuerKey(entry.issuer),
      referenceKey(entry.reference),
    ]);
    let group = groups.get(key);
    if (!group) {
      group = { issuer: entry.issuer, reference: entry.reference, entries: [] };
      groups.set(key, group);
    }
    group.entries.push({ entry, index });
  });
  return [...groups.values()].sort((left, right) =>
    compareText(groupSortKey(left), groupSortKey(right)),
  );
}

function sortedUniqueEvents(group: Grouped): DossierEntry[] {
  const seen = new Set<string>();
  const unique: { entry: DossierEntry; index: number }[] = [];
  for (const item of group.entries) {
    if (!seen.has(item.entry.id)) unique.push(item);
    seen.add(item.entry.id);
  }
  return unique
    .sort(
      (left, right) =>
        compareText(left.entry.date, right.entry.date) ||
        left.index - right.index,
    )
    .map((item) => item.entry);
}

function isFinancial(entry: DossierEntry): boolean {
  return ["invoice", "credit", "payment"].includes(entry.kind);
}

type Totals = { invoiced: number; credited: number; paid: number };

function balancesOf(
  events: readonly DossierEntry[],
  anomalies: Anomaly[],
  dossierId: string,
): Balance[] {
  const totals = new Map<string, Totals>();
  for (const event of events) {
    if (event.amountMinor !== null && event.currency === null) {
      flag(anomalies, dossierId, "missingCurrency", [event.id]);
    }
    if (!isFinancial(event)) continue;
    if (event.amountMinor === null) {
      flag(anomalies, dossierId, "missingAmount", [event.id]);
      continue;
    }
    if (event.currency === null) continue;
    let row = totals.get(event.currency);
    if (!row) {
      row = { invoiced: 0, credited: 0, paid: 0 };
      totals.set(event.currency, row);
    }
    if (event.kind === "invoice") row.invoiced += event.amountMinor;
    if (event.kind === "credit") row.credited += event.amountMinor;
    if (event.kind === "payment") row.paid += event.amountMinor;
  }
  for (const [currency, row] of totals) {
    if (
      [
        row.invoiced,
        row.credited,
        row.paid,
        row.invoiced - row.credited - row.paid,
      ].every(Number.isSafeInteger)
    )
      continue;
    totals.delete(currency);
    flag(
      anomalies,
      dossierId,
      "amountOverflow",
      events.filter((e) => e.currency === currency).map((e) => e.id),
    );
  }
  return [...totals.entries()]
    .sort(([left], [right]) => compareText(left, right))
    .map(([currency, row]) => ({
      currency,
      invoiced: row.invoiced,
      credited: row.credited,
      paid: row.paid,
      balance: row.invoiced - row.credited - row.paid,
    }));
}

function addBalanceAnomalies(
  events: readonly DossierEntry[],
  balances: readonly Balance[],
  anomalies: Anomaly[],
  dossierId: string,
): void {
  const withCurrency = events.filter((event) => event.currency !== null);
  if (new Set(withCurrency.map((event) => event.currency)).size > 1) {
    flag(
      anomalies,
      dossierId,
      "mixedCurrencies",
      withCurrency.map((event) => event.id),
    );
  }
  for (const balance of balances) {
    const inCurrency = events.filter(
      (event) =>
        isFinancial(event) &&
        event.amountMinor !== null &&
        event.currency === balance.currency,
    );
    if (balance.balance < 0) {
      flag(
        anomalies,
        dossierId,
        "negativeBalance",
        inCurrency.map((event) => event.id),
      );
    }
    if (balance.credited > balance.invoiced) {
      flag(
        anomalies,
        dossierId,
        "creditExceedsInvoiced",
        inCurrency
          .filter((event) => event.kind !== "payment")
          .map((event) => event.id),
      );
    }
  }
}

function firstOfKind(
  events: readonly DossierEntry[],
  kind: DossierEntry["kind"],
): DossierEntry | null {
  return events.find((event) => event.kind === kind) ?? null;
}

function addTimelineAnomalies(
  events: readonly DossierEntry[],
  today: string,
  anomalies: Anomaly[],
  dossierId: string,
): void {
  const future = events.filter((event) => event.date > today);
  if (future.length > 0) {
    flag(
      anomalies,
      dossierId,
      "futureDate",
      future.map((event) => event.id),
    );
  }
  const invoices = events.filter((event) => event.kind === "invoice");
  const earliestInvoice = firstOfKind(events, "invoice");
  const received = firstOfKind(events, "received");
  const payment = firstOfKind(events, "payment");
  if (invoices.length > 0 && !received) {
    flag(
      anomalies,
      dossierId,
      "missingReceipt",
      invoices.map((event) => event.id),
    );
  }
  if (payment && earliestInvoice && payment.date < earliestInvoice.date) {
    flag(anomalies, dossierId, "paymentBeforeInvoice", [
      payment.id,
      earliestInvoice.id,
    ]);
  }
  addCircuitAnomalies(events, invoices, anomalies, dossierId);
}

function addCircuitAnomalies(
  events: readonly DossierEntry[],
  invoices: readonly DossierEntry[],
  anomalies: Anomaly[],
  dossierId: string,
): void {
  const order: DossierEntry["kind"][] = [
    "received",
    "complete",
    "requested",
    "approved",
    "payment",
  ];
  let previous: DossierEntry | null = null;
  for (const kind of order) {
    const event = firstOfKind(events, kind);
    if (!event) continue;
    if (previous && event.date < previous.date) {
      flag(anomalies, dossierId, "circuitOutOfOrder", [previous.id, event.id]);
    }
    previous = event;
  }
  const payment = firstOfKind(events, "payment");
  if (!payment || invoices.length === 0) return;
  const missingStage = ["complete", "requested", "approved"].some(
    (kind) => firstOfKind(events, kind as DossierEntry["kind"]) === null,
  );
  if (missingStage) {
    flag(anomalies, dossierId, "incompleteCircuit", [
      payment.id,
      ...invoices.map((event) => event.id),
    ]);
  }
}

/**
 * Rebuilds dossiers, exact per-currency balances, invoice-cycle delays and
 * anomalies from entries already filtered for the caller's scope. Only
 * confirmed entries count for balances, metrics and anomalies; duplicates
 * keep their proofs in `events` and are flagged, but count once.
 */
export function dossierReport(
  entries: readonly DossierEntry[],
  today: string,
): DossierReport {
  const dossiers: DossierReport["dossiers"] = [];
  const anomalies: Anomaly[] = [];
  const measured: MeasuredDossier[] = [];
  for (const group of groupEntries(entries)) {
    const events = sortedUniqueEvents(group);
    const id = dossierIdOf(group.issuer, group.reference);
    const { canonical, duplicates, ambiguous } = dedupeConfirmed(events);
    for (const groupOfDuplicates of [...duplicates, ...ambiguous]) {
      flag(
        anomalies,
        id,
        "duplicate",
        groupOfDuplicates.map((event) => event.id),
      );
    }
    const balances = balancesOf(canonical, anomalies, id);
    addBalanceAnomalies(canonical, balances, anomalies, id);
    addTimelineAnomalies(canonical, today, anomalies, id);
    dossiers.push({
      id,
      issuer: group.issuer,
      reference: group.reference,
      events,
      balances,
    });
    measured.push({ id, events: canonical });
  }
  return { dossiers, metrics: dossierMetrics(measured, today), anomalies };
}
