import type { DossierEntry, DossierReport } from "@felis/shared";
import { type Settlement, splitDossierCycles } from "./dossier-allocation.ts";

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Milliseconds at UTC midnight for a valid YYYY-MM-DD date. */
export function dayNumber(date: string): number {
  const match = ISO_DAY.exec(date);
  if (!match) throw new RangeError(`Invalid ISO date: ${date}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.parse(date);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid ISO date: ${date}`);
  }
  return ms;
}

/** Whole calendar days from one ISO date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((dayNumber(to) - dayNumber(from)) / DAY_MS);
}

export function isoMonthRange(date: string): { from: string; to: string } {
  const month = date.slice(0, 7);
  const year = Number(date.slice(0, 4));
  const monthNumber = Number(date.slice(5, 7));
  const last = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(last).padStart(2, "0")}`,
  };
}

/** Median of observed durations; even counts average the two middle values. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? null;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** Nearest-rank 90th percentile of observed durations. */
export function percentile90(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(0, Math.ceil(sorted.length * 0.9) - 1);
  return sorted[rank] ?? null;
}

function earliest(
  events: readonly DossierEntry[],
  kind: DossierEntry["kind"],
): string | null {
  const dates = events
    .filter((event) => event.kind === kind)
    .map((event) => event.date)
    .sort();
  return dates[0] ?? null;
}

type CycleOutcome =
  | { state: "open" }
  | { state: "missing" }
  | { state: "complete"; days: number };

/**
 * One supplier invoice cycle runs from its receipt date to its execution
 * payment. Dates are only trusted when the confirmed events prove each step
 * and the settlement is explicitly tied to the invoice; an assumed allocation
 * or an unresolved discrepancy is not presented as an observed delay.
 */
function cycleOutcome(
  events: readonly DossierEntry[],
  settlement: Settlement,
  invoiceDate: string,
): CycleOutcome {
  if (settlement === "assumed" || settlement === "unresolved") {
    return { state: "missing" };
  }
  const received = earliest(events, "received");
  if (!received) return { state: "missing" };
  if (settlement === "open") return { state: "open" };
  const payment = earliest(events, "payment");
  if (!payment) return { state: "open" };
  const steps = [
    received,
    earliest(events, "complete"),
    earliest(events, "requested"),
    earliest(events, "approved"),
    payment,
  ];
  if (steps.some((step) => step === null)) return { state: "missing" };
  const dates = steps as string[];
  if (payment < invoiceDate) return { state: "missing" };
  for (let index = 1; index < dates.length; index += 1) {
    const previous = dates[index - 1] as string;
    const current = dates[index] as string;
    if (current < previous) return { state: "missing" };
  }
  return { state: "complete", days: daysBetween(received, payment) };
}

type Bucket = {
  from: string;
  to: string;
  count: number;
  open: number;
  missing: number;
  durations: number[];
};

function addCycleToBucket(
  buckets: Map<string, Bucket>,
  anchorDate: string,
  outcome: CycleOutcome,
): void {
  const key = anchorDate.slice(0, 7);
  let bucket = buckets.get(key);
  if (!bucket) {
    const range = isoMonthRange(anchorDate);
    bucket = { ...range, count: 0, open: 0, missing: 0, durations: [] };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (outcome.state === "open") bucket.open += 1;
  if (outcome.state === "missing") bucket.missing += 1;
  if (outcome.state === "complete") bucket.durations.push(outcome.days);
}

export type MeasuredDossier = {
  id: string;
  events: readonly DossierEntry[];
  settlement?: Settlement;
};

/**
 * Monthly, per-invoice-dossier metrics as of `today`. A dossier without a
 * confirmed invoice is not an invoice cycle. Events dated after today are
 * ignored for metrics, and cycles started after today are not counted.
 */
export function dossierMetrics(
  dossiers: readonly MeasuredDossier[],
  today: string,
): DossierReport["metrics"] {
  dayNumber(today);
  const buckets = new Map<string, Bucket>();
  for (const dossier of dossiers) {
    const cycles = dossier.settlement
      ? [{ events: dossier.events, settlement: dossier.settlement }]
      : splitDossierCycles(
          dossier.events.filter((event) => event.date <= today),
        ).cycles;
    for (const { events, settlement } of cycles) {
      const invoices = events
        .filter((event) => event.kind === "invoice")
        .map((event) => event.date)
        .sort();
      if (invoices.length === 0) continue;
      const received = earliest(events, "received");
      const anchor = received ?? (invoices[0] as string);
      if (anchor > today) continue;
      const outcome =
        ambiguousCycle(events) || settlement === "unresolved"
          ? { state: "missing" as const }
          : cycleOutcome(events, settlement, invoices[0] as string);
      addCycleToBucket(buckets, anchor, outcome);
    }
  }
  return [...buckets.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([, bucket]) => ({
      from: bucket.from,
      to: bucket.to,
      count: bucket.count,
      open: bucket.open,
      missing: bucket.missing,
      medianDays: median(bucket.durations),
      p90Days: percentile90(bucket.durations),
    }));
}

// Without an allocation identifier, a receipt and a payment could concern different invoices.
export function ambiguousCycle(events: readonly DossierEntry[]) {
  return (
    events.filter((e) => e.kind === "invoice").length > 1 ||
    events.filter((e) => e.kind === "payment").length > 1
  );
}
