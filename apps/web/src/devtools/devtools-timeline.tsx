import { contextCategories } from "@felis/shared";
import { type PointerEvent as ReactPointerEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { moneyText } from "../settings/usage/format.ts";
import { entryTitle } from "./trace-export.ts";
import {
  categoryHues,
  type TraceModel,
  type TracePoint,
} from "./trace-model.ts";
import {
  formatClock,
  formatCompact,
  formatDuration,
  formatNumber,
} from "./use-trace.ts";

function Totals({ model }: { model: TraceModel }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const duration = formatDuration(model.durationMs, locale) || "—";
  const parts = [
    t("timeline.totals.entries", {
      count: model.entries,
      entries: formatNumber(model.entries, locale),
    }),
    t("timeline.totals.requests", {
      count: model.requestCount,
      requests: formatNumber(model.requestCount, locale),
    }),
    duration,
    t("timeline.totals.tokensSent", {
      tokens: formatCompact(model.tokensSent, locale),
    }),
    ...(model.costUsd === null
      ? []
      : [t("timeline.totals.cost", { cost: moneyText(model.costUsd) })]),
  ];
  return <span>{parts.join(", ")}</span>;
}

function Step({
  point,
  windowTokens,
  active,
  onSelectStep,
}: {
  point: TracePoint;
  windowTokens: number;
  active: boolean;
  onSelectStep: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const scale = Math.max(windowTokens, 1);
  const label = t("timeline.stepLabel", {
    index: point.index + 1,
    title: entryTitle(point.entry, locale),
  });
  return (
    <button
      type="button"
      data-step={point.index}
      className={cn(active && "m-on", point.issues.length > 0 && "m-pbb")}
      aria-label={label}
      aria-pressed={active}
      onClick={() => onSelectStep(point.index)}
    >
      {[...contextCategories].reverse().map((category) => {
        const tokens = point.composition[category];
        if (tokens <= 0) return null;
        return (
          <s
            key={category}
            style={{
              ...skin({ h: categoryHues[category] }),
              height: `${Math.min(100, (tokens / scale) * 100)}%`,
            }}
          />
        );
      })}
    </button>
  );
}

export function DevtoolsTimeline({
  model,
  windowTokens,
  stepIndex,
  onSelectStep,
  onNow,
}: {
  model: TraceModel;
  windowTokens: number;
  stepIndex: number;
  onSelectStep: (index: number) => void;
  onNow: () => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const points = model.points;
  const point = points[stepIndex];
  const last = points.length - 1;
  const dragging = useRef(false);
  if (point === undefined) return null;
  function move(event: ReactPointerEvent<HTMLFieldSetElement>): void {
    if (!dragging.current) return;
    const element = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLButtonElement>("button[data-step]");
    const target = element?.dataset.step;
    if (target !== undefined) onSelectStep(Number(target));
  }
  return (
    <div className="m-dfr">
      <div className="m-tml">
        <b>
          {stepIndex === last
            ? t("timeline.now")
            : t("timeline.step", {
                index: stepIndex + 1,
                time: formatClock(point.entry.at, locale),
              })}
        </b>
        {stepIndex < last ? (
          <button type="button" onClick={onNow}>
            {t("timeline.present")}
          </button>
        ) : (
          <Totals model={model} />
        )}
      </div>
      <fieldset
        className="m-set0 m-dgr"
        aria-label={t("timeline.label")}
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        <i className="m-l90">
          <small>{t("timeline.compactLine")}</small>
        </i>
        {points.map((item) => (
          <Step
            key={item.index}
            point={item}
            windowTokens={windowTokens}
            active={item.index === stepIndex}
            onSelectStep={onSelectStep}
          />
        ))}
      </fieldset>
    </div>
  );
}
