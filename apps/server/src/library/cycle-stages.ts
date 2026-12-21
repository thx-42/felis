import type { DossierEntry, DossierReport } from "@felis/shared";
import { type Settlement, splitDossierCycles } from "./dossier-allocation.ts";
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
type Cycle = {
  id: string;
  anchor: string;
  events: DossierEntry[];
  settlement: Settlement;
  /** Counts a rework once per cycle, or once per dossier when unattributable. */
  reworkKey: string | null;
};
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
  for (const { id, events, settlement } of cycles) {
    const start = events.find((e) => e.kind === from);
    const end = events.find((e) => e.kind === to);
    if (
      settlement === "assumed" ||
      settlement === "unresolved" ||
      ambiguousCycle(events) ||
      !start ||
      (end && end.date < start.date)
    ) {
      missing++;
    } else if (end) {
      measured.push({
        id,
        days: daysBetween(start.date, end.date),
        proof: [start.id, end.id],
      });
    } else if (
      events.some((e) =>
        steps.slice(steps.indexOf(to) + 1).some((k) => k === e.kind),
      )
    ) {
      missing++;
    } else {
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
  const reworked = new Set<string>();
  for (const cycle of cycles) {
    if (cycle.reworkKey) reworked.add(cycle.reworkKey);
  }
  return {
    count: cycles.length,
    reworked: reworked.size,
    stages: steps.flatMap((from, i) => {
      const to = steps[i + 1];
      return to ? [stage(cycles, from, to, today)] : [];
    }),
  };
}

function cyclesOf(dossier: DossierReport["dossiers"][number], today: string) {
  const { canonical } = dedupeConfirmed(
    dossier.events.filter((e) => e.date <= today),
  );
  const split = splitDossierCycles(canonical);
  const sharedRework = split.shared.some((e) => e.kind === "rework");
  const cycles: Cycle[] = [];
  for (const cycle of split.cycles) {
    const invoice = cycle.events.find((e) => e.kind === "invoice");
    if (!invoice) continue;
    const id =
      split.cycles.length > 1 ? `${dossier.id}#${invoice.id}` : dossier.id;
    const ownRework = cycle.events.some((e) => e.kind === "rework");
    const reworkKey = sharedRework
      ? `dossier:${dossier.id}`
      : ownRework
        ? `cycle:${id}`
        : null;
    const anchor =
      cycle.events.find((e) => e.kind === "received")?.date ?? invoice.date;
    cycles.push({
      id,
      anchor,
      events: cycle.events,
      settlement: cycle.settlement,
      reworkKey,
    });
  }
  return cycles;
}

// Select by receipt date, retaining milestones outside the cohort window.
export function cycleCohorts(
  dossiers: DossierReport["dossiers"],
  period: Period,
  today: string,
) {
  const cycles: Cycle[] = [];
  for (const dossier of dossiers) {
    for (const cycle of cyclesOf(dossier, today)) {
      if (
        (period.from && cycle.anchor < period.from) ||
        (period.to && cycle.anchor > period.to)
      )
        continue;
      cycles.push(cycle);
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
