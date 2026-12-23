import type { ProjectActivity } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { chartColor, swatchStyle } from "../../ui/dither.tsx";
import {
  calendarOf,
  type Metric,
  measureOf,
  metrics,
} from "./activity-model.ts";
import { CalendarChart, shadeDensity } from "./calendar.tsx";
import { useDuration, useNumbers } from "./use-format.ts";

/** The colours that tell the agents apart, in the order of who worked most. */
export const workerColors = [
  chartColor.accent,
  chartColor.teal,
  chartColor.plum,
] as const;

const sumOf = (
  activity: ProjectActivity,
  field: "linesAdded" | "linesRemoved",
): number => activity.days.reduce((sum, day) => sum + day[field], 0);

/** How a day's value reads for a measure. */
function useMetricText(metric: Metric) {
  const { t } = useTranslation("projects");
  const duration = useDuration();
  const n = useNumbers();
  return (value: number, day?: ProjectActivity["days"][number]): string => {
    switch (metric) {
      case "messages":
        return t("activity.messages", { count: value });
      case "lines":
        return `+${n.plain(day?.linesAdded ?? 0)} −${n.plain(day?.linesRemoved ?? 0)}`;
      case "who":
        return duration(value);
      case "turns":
        return t("activity.turns", { count: value });
      case "tokens":
        return t("activity.tokens", { value: n.compact(value) });
    }
  };
}

function MetricTabs({
  metric,
  onPick,
}: {
  metric: Metric;
  onPick: (metric: Metric) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="seg flex-wrap">
      {metrics.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={metric === value}
          className={cn(metric === value && "on")}
          onClick={() => onPick(value)}
        >
          {t(`activity.metric.${value}`)}
        </button>
      ))}
    </div>
  );
}

/** Six months, a square a day, for a measure one picks; the shades follow the data. */
export function CalendarCard({
  activity,
  names,
}: {
  activity: ProjectActivity;
  /** The display name of an agent's member. */
  names: (memberId: string) => string;
}) {
  const { t } = useTranslation("projects");
  const [metric, setMetric] = useState<Metric>("messages");
  const n = useNumbers();
  const calendar = calendarOf(activity.days, new Date(), metric);
  const rank = activity.workers.map((worker) => worker.memberId);
  const colorOf = (memberId: string | null) =>
    workerColors[rank.indexOf(memberId ?? "")] ?? chartColor.muted;
  const text = useMetricText(metric);
  const added = sumOf(activity, "linesAdded");
  const removed = sumOf(activity, "linesRemoved");
  const bigTotal = {
    messages: n.plain(calendar.total),
    lines: `+${n.plain(added)}`,
    who: String(activity.workers.length),
    turns: n.plain(calendar.total),
    tokens: n.compact(calendar.total),
  }[metric];
  const unknown = metric === "lines" && !activity.linesKnown;
  const lowDay = activity.days.find(
    (day) => measureOf(day, metric) === calendar.lowest,
  );
  const highDay = activity.days.find(
    (day) => measureOf(day, metric) === calendar.highest,
  );
  return (
    <div className="card flex min-w-0 flex-col gap-2 p-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="label">{t("activity.daily")}</h3>
        <MetricTabs metric={metric} onPick={setMetric} />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[32px] font-semibold leading-tight tracking-tight">
          {bigTotal}{" "}
          <span className="t3 text-[15px] font-medium">
            {t(`activity.total.${metric}`, { removed: n.plain(removed) })}
          </span>
        </p>
        <p className="t3 text-xs">
          {unknown
            ? t("activity.linesOff")
            : metric === "who"
              ? t("activity.whoNote")
              : calendar.record === undefined
                ? ""
                : t("activity.record", {
                    value: text(
                      measureOf(calendar.record, metric),
                      calendar.record,
                    ),
                    date: n.day(calendar.record.date),
                  })}
        </p>
      </div>
      <CalendarChart
        calendar={calendar}
        colorOf={(cell) =>
          metric === "who"
            ? colorOf(cell.day?.topMemberId ?? null)
            : chartColor.accent
        }
        say={(cell) => {
          const date = n.day(cell.date);
          if (cell.level === 0) return `${date} : ${t("activity.nothing")}`;
          const value = text(measureOf(cell.day, metric), cell.day);
          const who = cell.day?.topMemberId;
          return metric === "who" && who
            ? `${date} : ${names(who)}, ${value}`
            : `${date} : ${value}`;
        }}
      />
      <Legend
        metric={metric}
        low={text(calendar.lowest, lowDay)}
        high={text(calendar.highest, highDay)}
        workers={activity.workers.map((worker, index) => ({
          name: names(worker.memberId),
          color: workerColors[index] ?? chartColor.muted,
        }))}
        scaleColor={chartColor.accent}
        empty={calendar.highest === 0}
      />
    </div>
  );
}

function Legend({
  metric,
  low,
  high,
  workers,
  scaleColor,
  empty,
}: {
  metric: Metric;
  empty: boolean;
  low: string;
  high: string;
  workers: { name: string; color: string }[];
  scaleColor: string;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="t2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
      {metric === "who"
        ? workers.map((worker) => (
            <span
              key={worker.name}
              className="inline-flex items-center gap-1.5"
            >
              <i
                className="size-2.5 rounded-[3px]"
                style={{ background: worker.color }}
              />
              {worker.name}
            </span>
          ))
        : null}
      {empty ? null : (
        <span className="inline-flex items-center gap-2">
          {t("activity.scaleFrom", { value: low })}
          <span className="inline-flex gap-1" aria-hidden="true">
            {shadeDensity.map((density) => (
              <i
                key={density}
                className="size-2.5 rounded-[3px]"
                style={
                  density === 0
                    ? { background: "var(--raised)" }
                    : swatchStyle(scaleColor, density)
                }
              />
            ))}
          </span>
          {t("activity.scaleTo", { value: high })}
        </span>
      )}
    </div>
  );
}
