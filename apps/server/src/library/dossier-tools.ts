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

export async function dossierTool(
  where: DocumentToolReady,
  name: string,
  raw: unknown,
) {
  const filter = filters.parse(raw);
  const events = (
    await visibleEvents(where, docScopeNow(), filter.knownAt)
  ).filter(
    (e) =>
      (name !== "query_events" ||
        ((!filter.eventId || filter.eventId === e.id) &&
          (!filter.kind || filter.kind === e.kind))) &&
      (!filter.reference ||
        referenceKey(e.reference) === referenceKey(filter.reference)) &&
      (!filter.issuer ||
        issuerKey(e.issuer).includes(issuerKey(filter.issuer))) &&
      (name === "cycle_metrics" ||
        ((!filter.from || e.date >= filter.from) &&
          (!filter.to || e.date <= filter.to))),
  );
  const asOf = filter.knownAt ?? today();
  const report = dossierReport(events, asOf);
  const cohorts =
    name === "cycle_metrics"
      ? cycleCohorts(report.dossiers, filter, asOf)
      : undefined;
  const rows = cohorts
    ? dossierMetrics(cohorts.metricsInput, asOf)
    : name === "list_anomalies"
      ? report.anomalies
      : name === "dossier_timeline"
        ? report.dossiers.flatMap((d) =>
            d.events.map((e) => ({
              dossierId: d.id,
              balances: d.balances,
              event: e,
            })),
          )
        : events;
  const counted = cohorts
    ? cohorts.metricsInput.flatMap((c) => c.events)
    : events;
  const result = {
    filter,
    comparison: cohorts?.comparison,
    total: rows.length,
    confirmed: counted.filter((e) => e.confirmed).length,
    observed: counted.length,
    items: rows.slice(filter.offset, filter.offset + filter.limit),
  };
  return { text: where.registry.mask(JSON.stringify(result)), failed: false };
}
