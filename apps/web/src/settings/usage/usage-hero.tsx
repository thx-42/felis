import type { UsageReport } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../../kit/controls.tsx";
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
    <div className="m-lgd">
      {providers.map((one) => (
        <span key={one.providerId}>
          <i style={{ background: one.color }} />
          {label(one.providerId)}
          <b>{tokensText(one.tokens)}</b>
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
    <Segmented
      className="ml-auto"
      label={t("usage.metric")}
      value={metric}
      options={(["tokens", "cost"] as const).map((id) => ({
        id,
        label: t(`usage.metrics.${id}`),
      }))}
      onChange={onChange}
    />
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
    <div className="m-pan">
      <div className="m-flx mb-[13px] flex-wrap">
        <span className="m-gr">
          <h3>{t(`usage.periods.${report.range}`)}</h3>
          <p>
            {priced
              ? t("usage.heroValue", {
                  cost: moneyText(report.totals.cost ?? 0),
                  count: report.totals.runs,
                })
              : t("usage.heroRuns", { count: report.totals.runs })}
          </p>
        </span>
        {priced ? <MetricSwitch metric={metric} onChange={setMetric} /> : null}
      </div>
      <StackedChart
        series={chartSeries(report, providers, metric, label)}
        labels={bucketLabels(report)}
        format={format}
        label={t(`usage.chartLabel.${metric}`)}
      />
      <Split providers={providers} label={label} />
    </div>
  );
}
