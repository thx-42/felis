import type { DossierEntry, DossierReport } from "@felis/shared";
import { splitCycles } from "./dossier-allocation.ts";
import { dedupeConfirmed } from "./dossier-facts.ts";
import {
  ambiguousCycle,
  daysBetween,
  median,
  percentile90,
} from "./dossier-metrics.ts";

const steps = [
  "received",
  "complete",
  "requested",
  "approved",
  "payment",
] as const;
type Cycle = { id: string; anchor: string; events: DossierEntry[] };
type Period = {
  from?: string | undefined;
  to?: string | undefined;
  splitAt?: string | undefined;
};

function stage(
  cycles: Cycle[],
  from: (typeof steps)[number],
  to: (typeof steps)[number],
  today: string,
) {
  const measured = [];
  let missing = 0,
    unobserved = 0,
    oldestDays = 0;
  for (const { id, events } of cycles) {
    const start = events.find((e) => e.kind === from);
    const end = events.find((e) => e.kind === to);
    if (ambiguousCycle(events) || !start || (end && end.date < start.date))
      missing++;
    else if (end)
      measured.push({
        id,
        days: daysBetween(start.date, end.date),
        proof: [start.id, end.id],
      });
    else if (
      events.some((e) =>
        steps.slice(steps.indexOf(to) + 1).some((k) => k === e.kind),
      )
    )
      missing++;
    else {
      unobserved++;
      oldestDays = Math.max(oldestDays, daysBetween(start.date, today));
    }
  }
  const days = measured.map((m) => m.days);
  return {
    from,
    to,
    measured: days.length,
    missing,
    unobserved,
    oldestDays: unobserved ? oldestDays : null,
    medianDays: median(days),
    p90Days: percentile90(days),
    longest: measured.sort((a, b) => b.days - a.days).slice(0, 3),
  };
}

function summarize(cycles: Cycle[], today: string) {
  return {
    count: cycles.length,
    reworked: cycles.filter((c) => c.events.some((e) => e.kind === "rework"))
      .length,
    stages: steps.flatMap((from, i) => {
      const to = steps[i + 1];
      return to ? [stage(cycles, from, to, today)] : [];
    }),
  };
}

// Select by receipt date, retaining milestones outside the cohort window.
export function cycleCohorts(
  dossiers: DossierReport["dossiers"],
  period: Period,
  today: string,
) {
  const cycles: Cycle[] = [];
  for (const dossier of dossiers) {
    const { canonical } = dedupeConfirmed(
      dossier.events.filter((e) => e.date <= today),
    );
    const split = splitCycles(canonical);
    for (const events of split) {
      const invoice = events.find((e) => e.kind === "invoice");
      if (!invoice) continue;
      const anchor =
        events.find((e) => e.kind === "received")?.date ?? invoice.date;
      if (
        (period.from && anchor < period.from) ||
        (period.to && anchor > period.to)
      )
        continue;
      const id = split.length > 1 ? `${dossier.id}#${invoice.id}` : dossier.id;
      cycles.push({ id, events, anchor });
    }
  }
  const { splitAt } = period;
  return {
    metricsInput: cycles,
    comparison: splitAt
      ? {
          before: summarize(
            cycles.filter((c) => c.anchor < splitAt),
            today,
          ),
          after: summarize(
            cycles.filter((c) => c.anchor >= splitAt),
            today,
          ),
        }
      : summarize(cycles, today),
  };
}
