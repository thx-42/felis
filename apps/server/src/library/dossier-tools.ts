import { dossierEventSchema, type Locale } from "@felis/shared";
import { z } from "zod";
import { translate } from "../i18n/i18n.ts";
import { cycleCohorts } from "./cycle-stages.ts";
import { docScopeNow } from "./doc-scope.ts";
import { today } from "./document-note.ts";
import type { DocumentToolReady } from "./document-tools.ts";
import { dossierReport } from "./dossier-analysis.ts";
import { issuerKey, referenceKey } from "./dossier-keys.ts";
import { dossierMetrics } from "./dossier-metrics.ts";
import { visibleEvents } from "./dossier-store.ts";

export const dossierNames = [
  "dossier_timeline",
  "query_events",
  "cycle_metrics",
  "list_anomalies",
] as const;
const filters = z.object({
  eventId: z.string().max(100).optional(),
  kind: dossierEventSchema.shape.kind.optional(),
  reference: z.string().trim().min(1).max(200).optional(),
  issuer: z.string().trim().min(1).max(200).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  knownAt: z.iso.date().optional(),
  splitAt: z.iso.date().optional(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(50).default(15),
});
export type DossierFilter = z.infer<typeof filters>;

export function dossierSpecs(locale: Locale) {
  return Object.fromEntries(
    dossierNames.map((name) => [
      name,
      {
        description: translate(locale, `library:model.${name}`),
        inputSchema: filters,
      },
    ]),
  );
}

type Entry = Awaited<ReturnType<typeof visibleEvents>>[number];

function inPeriod(entry: Entry, filter: DossierFilter): boolean {
  return (
    (!filter.from || entry.date >= filter.from) &&
    (!filter.to || entry.date <= filter.to)
  );
}

function matchesScope(entry: Entry, name: string, filter: DossierFilter) {
  return (
    (name !== "query_events" ||
      ((!filter.eventId || filter.eventId === entry.id) &&
        (!filter.kind || filter.kind === entry.kind))) &&
    (!filter.reference ||
      referenceKey(entry.reference) === referenceKey(filter.reference)) &&
    (!filter.issuer ||
      issuerKey(entry.issuer).includes(issuerKey(filter.issuer)))
  );
}

/**
 * Period dates select displayed movements; a dossier balance is always
 * computed from the whole dossier so a January invoice and its February
 * payment still show a zero balance when February is displayed.
 */
export function dossierView(
  entries: readonly Entry[],
  name: string,
  filter: DossierFilter,
  asOf: string,
) {
  const matched = entries.filter((entry) => matchesScope(entry, name, filter));
  const report = dossierReport(matched, asOf);
  const cohorts =
    name === "cycle_metrics"
      ? cycleCohorts(report.dossiers, filter, asOf)
      : undefined;
  const periodEntries = matched.filter((entry) => inPeriod(entry, filter));
  const rows = cohorts
    ? dossierMetrics(cohorts.metricsInput, asOf)
    : name === "list_anomalies"
      ? report.anomalies
      : name === "dossier_timeline"
        ? report.dossiers.flatMap((dossier) =>
            dossier.events
              .filter((event) => inPeriod(event, filter))
              .map((event) => ({
                dossierId: dossier.id,
                balances: dossier.balances,
                event,
              })),
          )
        : periodEntries;
  const counted = cohorts
    ? cohorts.metricsInput.flatMap((cycle) => cycle.events)
    : name === "list_anomalies"
      ? matched
      : periodEntries;
  return {
    filter,
    comparison: cohorts?.comparison,
    total: rows.length,
    confirmed: counted.filter((entry) => entry.confirmed).length,
    observed: counted.length,
    items: rows.slice(filter.offset, filter.offset + filter.limit),
  };
}

export async function dossierTool(
  where: DocumentToolReady,
  name: string,
  raw: unknown,
) {
  const filter = filters.parse(raw);
  const entries = await visibleEvents(where, docScopeNow(), filter.knownAt);
  const asOf = filter.knownAt ?? today();
  const result = dossierView(entries, name, filter, asOf);
  return { text: where.registry.mask(JSON.stringify(result)), failed: false };
}
