import type { UsageReport } from "@felis/shared";
import { bucketText, seriesColor } from "./format.ts";
import type { Series } from "./stacked-chart.tsx";

export type Metric = "tokens" | "cost";

/** The providers in a steady order, so each keeps its colour from one period to another. */
export function orderedProviders(report: UsageReport) {
  return [...report.providers]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((one, index) => ({ ...one, color: seriesColor(index) }));
}

export type ColoredProvider = ReturnType<typeof orderedProviders>[number];

/** One series per provider, bottom first: the biggest at the bottom. */
export function chartSeries(
  report: UsageReport,
  providers: ColoredProvider[],
  metric: Metric,
  label: (providerId: string) => string,
): Series[] {
  return [...providers]
    .sort((a, b) => b.tokens - a.tokens)
    .map((one) => ({
      key: one.providerId,
      name: label(one.providerId),
      color: one.color,
      values: report.buckets.map(
        (bucket) => bucket.byProvider[one.providerId]?.[metric] ?? 0,
      ),
    }));
}

export function bucketLabels(report: UsageReport): string[] {
  const monthly = report.range === "year";
  return report.buckets.map((bucket) =>
    bucketText(bucket.start, monthly, report.timezone),
  );
}

/** Tokens of each bucket, all providers together. */
export function bucketTotals(report: UsageReport): number[] {
  return report.buckets.map((bucket) =>
    Object.values(bucket.byProvider).reduce((sum, one) => sum + one.tokens, 0),
  );
}

/** Change against the period before, in percent; null without a period before. */
export function change(report: UsageReport): number | null {
  if (report.previousTokens === 0) return null;
  return Math.round(
    ((report.totals.tokens - report.previousTokens) / report.previousTokens) *
      100,
  );
}

/** The busiest bucket: when, how much, and the provider that weighed most. */
export function peak(report: UsageReport) {
  const totals = bucketTotals(report);
  const max = Math.max(0, ...totals);
  const index = totals.indexOf(max);
  const bucket = report.buckets[index];
  if (!bucket || max === 0) return null;
  const top = Object.entries(bucket.byProvider).sort(
    (a, b) => b[1].tokens - a[1].tokens,
  )[0];
  return { start: bucket.start, tokens: max, providerId: top?.[0] ?? null };
}
