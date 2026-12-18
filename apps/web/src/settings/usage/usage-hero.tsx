import type { UsageReport } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { moneyText, tokensText } from "./format.ts";
import { StackedChart } from "./stacked-chart.tsx";
import {
  bucketLabels,
  type ColoredProvider,
  chartSeries,
  type Metric,
} from "./usage-model.ts";

function Split({
  providers,
  label,
}: {
  providers: ColoredProvider[];
  label: (providerId: string) => string;
}) {
  return (
    <div className="mt-4 flex flex-col gap-2">
      {providers.map((one) => (
        <span
          key={one.providerId}
          className="flex items-center gap-2 text-[13px] text-ink-2"
        >
          <i
            className="size-2 flex-none rounded-[2px]"
            style={{ background: one.color }}
          />
          <span className="truncate">{label(one.providerId)}</span>
          <span className="num ml-auto font-medium text-ink">
            {tokensText(one.tokens)}
          </span>
          <span className="w-16 text-right text-ink-3">
            {one.cost === null ? "—" : moneyText(one.cost)}
          </span>
        </span>
      ))}
    </div>
  );
}

function MetricSwitch({
  metric,
  onChange,
}: {
  metric: Metric;
  onChange: (metric: Metric) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <fieldset className="seg ml-auto" aria-label={t("usage.metric")}>
      {(["tokens", "cost"] as const).map((one) => (
        <button
          key={one}
          type="button"
          aria-pressed={metric === one}
          className={metric === one ? "on" : undefined}
          onClick={() => onChange(one)}
        >
          {t(`usage.metrics.${one}`)}
        </button>
      ))}
    </fieldset>
  );
}

/** The period at a glance: tokens, their API value, and the chart by provider. */
export function UsageHero({
  report,
  providers,
  label,
}: {
  report: UsageReport;
  providers: ColoredProvider[];
  label: (providerId: string) => string;
}) {
  const { t } = useTranslation("settings");
  const [chosen, setMetric] = useState<Metric>("tokens");
  const priced = report.totals.cost !== null;
  const metric = priced ? chosen : "tokens";
  const format = metric === "cost" ? moneyText : tokensText;
  return (
    <div className="glow grid grid-cols-1 gap-7 px-6 pt-5.5 pb-4.5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
      <div className="relative flex flex-col">
        <span className="eyebrow">{t(`usage.periods.${report.range}`)}</span>
        <span className="mt-2.5 flex flex-wrap items-baseline gap-1.5">
          <span className="num text-[52px] leading-none tracking-[-0.04em]">
            {tokensText(report.totals.tokens)}
          </span>
          <span className="text-xl font-medium text-ink-2">
            {t("usage.tokens")}
          </span>
        </span>
        <p className="mt-2 text-ink-2">
          {priced
            ? t("usage.heroValue", {
                cost: moneyText(report.totals.cost ?? 0),
                count: report.totals.runs,
              })
            : t("usage.heroRuns", { count: report.totals.runs })}
        </p>
        <Split providers={providers} label={label} />
      </div>
      <div className="relative flex min-w-0 flex-col gap-1.5">
        {priced ? <MetricSwitch metric={metric} onChange={setMetric} /> : null}
        <StackedChart
          series={chartSeries(report, providers, metric, label)}
          labels={bucketLabels(report)}
          format={format}
          label={t(`usage.chartLabel.${metric}`)}
        />
      </div>
    </div>
  );
}
