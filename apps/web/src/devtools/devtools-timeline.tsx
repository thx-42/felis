import { contextCategories } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { entryTitle } from "./trace-export.ts";
import {
  categoryColors,
  compactAt,
  entryColor,
  stackedAreas,
  type TraceModel,
  type TracePoint,
} from "./trace-model.ts";
import {
  contextPercent,
  formatClock,
  formatCompact,
  formatDuration,
  formatNumber,
  formatPercent,
} from "./use-trace.ts";

const prevIcon = "m15 18-6-6 6-6";
const nextIcon = "m9 18 6-6-6-6";
const endIcon = "m7 18 6-6-6-6M17 6v12";
type Select = (index: number) => void;
type ChartProps = {
  points: readonly TracePoint[];
  windowTokens: number;
  selected: number;
  onSelect: Select;
};
type LegendProps = {
  point: TracePoint;
  windowTokens: number;
  index: number;
  isNow: boolean;
};
function Legend({ point, windowTokens, index, isNow }: LegendProps) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const width = (value: number) =>
    `${Math.max(0, contextPercent(value, windowTokens))}%`;
  return (
    <div className="flex flex-col gap-1 border-r border-line p-3.5">
      <span className="eyebrow">
        {isNow ? t("timeline.contextNow") : t("timeline.contextAt", { index })}
      </span>
      <div className="flex items-baseline gap-1.5">
        <span className="num text-[26px] leading-none">
          {formatCompact(point.total, locale)}
        </span>
        <small className="font-medium text-[13px] text-ink-3">
          {`/ ${formatCompact(windowTokens, locale)} · ${formatPercent(point.total, windowTokens, locale)}`}
        </small>
      </div>
      <div className="my-2 flex h-2.5 overflow-hidden rounded-full bg-line-2">
        {contextCategories.map((category) => (
          <i
            key={category}
            style={{
              width: width(point.composition[category]),
              background: categoryColors[category],
            }}
          />
        ))}
      </div>
      {contextCategories.map((category) => (
        <div
          key={category}
          className="grid grid-cols-[10px_1fr_auto] items-center gap-2 text-[12.5px] text-ink-2"
        >
          <i
            className="size-2.5 rounded-[3px]"
            style={{ background: categoryColors[category] }}
          />
          <span className="truncate">{t(`categories.${category}`)}</span>
          <span className="font-medium text-ink tabular-nums">
            {formatCompact(point.composition[category], locale)}
          </span>
        </div>
      ))}
    </div>
  );
}
function Areas({
  points,
  windowTokens,
}: Pick<ChartProps, "points" | "windowTokens">) {
  const y = (value: number) => 100 - (value / Math.max(windowTokens, 1)) * 100;
  const line = {
    x1: 0,
    x2: 1000,
    strokeDasharray: "3 3",
    vectorEffect: "non-scaling-stroke" as const,
  };
  return (
    <svg
      className="absolute inset-0 size-full"
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {stackedAreas(points, windowTokens).map((area) => (
        <path
          key={area.category}
          d={area.d}
          style={{
            fill: categoryColors[area.category],
            stroke: categoryColors[area.category],
          }}
          fillOpacity={0.5}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <line
        {...line}
        y1={y(windowTokens)}
        y2={y(windowTokens)}
        stroke="var(--ink-3)"
      />
      <line
        {...line}
        y1={y(windowTokens * compactAt)}
        y2={y(windowTokens * compactAt)}
        stroke="var(--warn)"
        strokeOpacity={0.6}
      />
    </svg>
  );
}
function Plot({ points, windowTokens, selected, onSelect }: ChartProps) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const left = ((selected + 1) / points.length) * 100;
  return (
    <div className="relative h-[118px]">
      <Areas points={points} windowTokens={windowTokens} />
      <span className="absolute top-0 right-1 font-mono text-[10.5px] font-medium text-ink-3">
        {t("timeline.windowLine", {
          tokens: formatCompact(windowTokens, locale),
        })}
      </span>
      <span className="absolute right-1 font-mono text-[10.5px] font-medium text-warn [top:10%]">
        {t("timeline.compactLine")}
      </span>
      <div
        className="pointer-events-none absolute inset-y-0 right-0"
        style={{
          left: `${left}%`,
          backgroundImage:
            "repeating-linear-gradient(135deg, color-mix(in srgb, var(--bg) 72%, transparent) 0 6px, color-mix(in srgb, var(--bg) 55%, transparent) 6px 12px)",
        }}
      />
      <div
        className="pointer-events-none absolute top-[-4px] bottom-[-30px] z-[2] -ml-px w-0.5 bg-ink shadow-[0_0_0_3px_color-mix(in_srgb,var(--ink)_10%,transparent)]"
        style={{ left: `${left}%` }}
      />
      <div className="absolute inset-0 flex">
        {points.map((point) => (
          <button
            key={point.index}
            type="button"
            className="flex-1 border-0 bg-transparent p-0 hover:bg-ink/[.04]"
            title={t("timeline.columnTitle", {
              index: point.index,
              type: point.entry.type,
              title: entryTitle(point.entry),
            })}
            onClick={() => onSelect(point.index)}
          />
        ))}
      </div>
    </div>
  );
}
type LaneProps = Omit<ChartProps, "windowTokens">;
function Lane({ points, selected, onSelect }: LaneProps) {
  const n = points.length;
  return (
    <div className="relative h-3.5">
      {points.map((point) => (
        <button
          key={point.index}
          type="button"
          aria-label={`#${point.index} ${point.entry.type}`}
          title={point.entry.type}
          onClick={() => onSelect(point.index)}
          className="absolute top-[3px] -ml-[3px] h-2 w-1.5 rounded-[2px]"
          style={{
            left: `${((point.index + 0.5) / n) * 100}%`,
            background: entryColor(point.entry),
            opacity: point.index > selected ? 0.3 : 1,
          }}
        />
      ))}
    </div>
  );
}
type PagerProps = { selected: number; last: number; onSelect: Select };
function NavButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: string;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="icon-btn size-6"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <LineIcon d={icon} className="size-4" />
    </button>
  );
}
function Pager({ selected, last, onSelect }: PagerProps) {
  const { t } = useTranslation("devtools");
  return (
    <>
      <NavButton
        icon={prevIcon}
        label={t("timeline.prev")}
        disabled={selected <= 0}
        onClick={() => onSelect(Math.max(0, selected - 1))}
      />
      <NavButton
        icon={nextIcon}
        label={t("timeline.next")}
        disabled={selected >= last}
        onClick={() => onSelect(Math.min(last, selected + 1))}
      />
    </>
  );
}
function Totals({ model }: { model: TraceModel }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const texts = [
    t("timeline.totals.entries", {
      count: model.entries,
      entries: formatNumber(model.entries, locale),
    }),
    t("timeline.totals.requests", {
      count: model.requestCount,
      requests: formatNumber(model.requestCount, locale),
    }),
    t("timeline.totals.tokensSent", {
      tokens: formatCompact(model.tokensSent, locale),
    }),
    t("timeline.totals.duration", {
      duration: formatDuration(model.durationMs, locale) || "—",
    }),
  ];
  return (
    <span className="flex gap-3.5 whitespace-nowrap text-xs text-ink-3">
      {texts.map((text) => (
        <span key={text}>{text}</span>
      ))}
    </span>
  );
}
type FootProps = {
  model: TraceModel;
  point: TracePoint;
  selected: number;
  onSelect: Select;
};
function Foot({ model, point, selected, onSelect }: FootProps) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const last = model.points.length - 1;
  return (
    <div className="flex items-center gap-2 text-xs text-ink-3">
      <Pager selected={selected} last={last} onSelect={onSelect} />
      <span>
        {t("timeline.position", {
          index: selected,
          time: formatClock(point.entry.at, locale),
        })}
      </span>
      <span className="flex-1" />
      {selected < last ? (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => onSelect(last)}
        >
          <LineIcon d={endIcon} className="size-4" />
          {t("timeline.present")}
        </button>
      ) : (
        <Totals model={model} />
      )}
    </div>
  );
}
type TimelineProps = {
  model: TraceModel;
  selected: number;
  windowTokens: number;
  onSelect: Select;
};
export function DevtoolsTimeline({
  model,
  selected,
  windowTokens,
  onSelect,
}: TimelineProps) {
  const point = model.points[selected];
  if (point === undefined) return null;
  return (
    <div className="grid flex-none grid-cols-[232px_1fr] border-b border-line bg-bg">
      <Legend
        point={point}
        windowTokens={windowTokens}
        index={selected}
        isNow={selected === model.points.length - 1}
      />
      <div className="flex flex-col gap-1.5 px-4 pt-3 pb-2 pl-3">
        <Plot
          points={model.points}
          windowTokens={windowTokens}
          selected={selected}
          onSelect={onSelect}
        />
        <Lane points={model.points} selected={selected} onSelect={onSelect} />
        <Foot
          model={model}
          point={point}
          selected={selected}
          onSelect={onSelect}
        />
      </div>
    </div>
  );
}
