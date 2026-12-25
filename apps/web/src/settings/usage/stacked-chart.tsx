import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Plot, paintDither } from "./dither-paint.ts";

export type Series = {
  key: string;
  name: string;
  /** A CSS colour, var() allowed. */
  color: string;
  values: number[];
};

const left = 48;
const bottom = 22;

/** The size of an element, kept up to date. */
function useSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** Cumulative values, bottom series first. */
function stacked(series: Series[]): number[][] {
  let sum: number[] = [];
  return series.map((one) => {
    sum = one.values.map((value, i) => value + (sum[i] ?? 0));
    return sum;
  });
}

/**
 * The day under the pointer, from its distance to the plotting area's left
 * edge (the hover area already starts at `plot.left`).
 */
export function dayAt(plot: Plot, last: number, fromLeft: number): number {
  const share = fromLeft / (plot.x(last) - plot.left || 1);
  return Math.max(0, Math.min(last, Math.round(share * last)));
}

export function makePlot(
  width: number,
  height: number,
  count: number,
  max: number,
) {
  const span = Math.max(1, count - 1);
  return {
    width,
    height,
    left,
    bottom,
    x: (i: number) => left + (i / span) * (width - left - 4),
    y: (v: number) => height - bottom - (v / max) * (height - bottom - 8),
  } satisfies Plot;
}

/** Paints the dither once the colours of the series are known. */
function useDither(
  canvas: React.RefObject<HTMLCanvasElement | null>,
  probe: React.RefObject<HTMLSpanElement | null>,
  plot: Plot,
  stacks: number[][],
  series: Series[],
) {
  useEffect(() => {
    const element = canvas.current;
    const sample = probe.current;
    if (!element || !sample || plot.width === 0) return;
    const ratio = window.devicePixelRatio || 1;
    element.width = Math.round(plot.width * ratio);
    element.height = Math.round(plot.height * ratio);
    const context = element.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Canvas does not read CSS variables: a probe resolves each colour.
    const colors = series.map((one) => {
      sample.style.color = one.color;
      return getComputedStyle(sample).color;
    });
    paintDither(context, plot, stacks, colors);
  }, [canvas, probe, plot, stacks, series]);
}

/**
 * Providers stacked day by day, each band in ordered dither under a sharp top
 * line; hovering shows the day's figures (D-287).
 */
export function StackedChart({
  series,
  labels,
  format,
  label,
}: {
  series: Series[];
  labels: string[];
  format: (value: number) => string;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const { width, height } = useSize(box);
  const [hover, setHover] = useState<number | null>(null);
  const stacks = useMemo(() => stacked(series), [series]);
  const totals = stacks.at(-1) ?? [];
  const max = Math.max(1, ...totals) * 1.08;
  const plot = useMemo(
    () => makePlot(width, height, labels.length, max),
    [width, height, labels.length, max],
  );
  useDither(canvas, probe, plot, stacks, series);
  return (
    <div ref={box} className="relative h-[230px] w-full">
      <span ref={probe} className="hidden" />
      <canvas
        ref={canvas}
        className="absolute inset-0 size-full [image-rendering:pixelated]"
      />
      {width > 0 ? (
        <ChartLines
          plot={plot}
          series={series}
          stacks={stacks}
          labels={labels}
          max={max / 1.08}
          format={format}
          label={label}
          hover={hover}
          onHover={setHover}
        />
      ) : null}
      {hover !== null ? (
        <ChartTip
          plot={plot}
          index={hover}
          series={series}
          total={totals[hover] ?? 0}
          day={labels[hover] ?? ""}
          format={format}
        />
      ) : null}
    </div>
  );
}

/** Three horizontal guides, at zero, half and the top, with their values. */
function ChartGrid({
  plot,
  max,
  format,
}: {
  plot: Plot;
  max: number;
  format: (value: number) => string;
}) {
  return [0, 0.5, 1].map((f) => (
    <g key={f}>
      <line
        x1={plot.left}
        x2={plot.width}
        y1={plot.y(max * f)}
        y2={plot.y(max * f)}
        className="stroke-line"
      />
      <text
        x={plot.left - 8}
        y={plot.y(max * f) + 4}
        textAnchor="end"
        className="fill-ink-3 text-[11px]"
      >
        {format(max * f)}
      </text>
    </g>
  ));
}

function ChartLines({
  plot,
  series,
  stacks,
  labels,
  max,
  format,
  label,
  hover,
  onHover,
}: {
  plot: Plot;
  series: Series[];
  stacks: number[][];
  labels: string[];
  max: number;
  format: (value: number) => string;
  label: string;
  hover: number | null;
  onHover: (index: number | null) => void;
}) {
  const last = labels.length - 1;
  const marks = [
    ...new Set([0, Math.round(last / 3), Math.round((2 * last) / 3), last]),
  ];
  return (
    <svg
      role="img"
      aria-label={label}
      className="relative block size-full overflow-visible"
    >
      <ChartGrid plot={plot} max={max} format={format} />
      {stacks.map((stack, band) => (
        <polyline
          key={series[band]?.key}
          points={stack.map((v, i) => `${plot.x(i)},${plot.y(v)}`).join(" ")}
          fill="none"
          stroke={series[band]?.color}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      ))}
      {marks.map((i) => (
        <text
          key={i}
          x={plot.x(i)}
          y={plot.height - 4}
          textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
          className="fill-ink-3 text-[11px]"
        >
          {labels[i]}
        </text>
      ))}
      {hover !== null ? (
        <line
          x1={plot.x(hover)}
          x2={plot.x(hover)}
          y1={0}
          y2={plot.height - plot.bottom}
          className="stroke-ink opacity-50"
        />
      ) : null}
      <rect
        x={plot.left}
        y={0}
        width={Math.max(0, plot.width - plot.left)}
        height={Math.max(0, plot.height - plot.bottom)}
        fill="transparent"
        onPointerMove={(event) => {
          const area = event.currentTarget.getBoundingClientRect();
          onHover(dayAt(plot, last, event.clientX - area.left));
        }}
        onPointerLeave={() => onHover(null)}
      />
    </svg>
  );
}

function ChartTip({
  plot,
  index,
  series,
  total,
  day,
  format,
}: {
  plot: Plot;
  index: number;
  series: Series[];
  total: number;
  day: string;
  format: (value: number) => string;
}) {
  const { t } = useTranslation("settings");
  const x = plot.x(index);
  const flip = x > plot.width - 220;
  return (
    <div
      className="pop pointer-events-none absolute top-0 z-10 flex min-w-[190px] flex-col gap-[5px] px-[13px] py-[8px] text-[13px]"
      style={flip ? { right: plot.width - x + 14 } : { left: x + 14 }}
    >
      <span className="text-xs text-ink-3">{day}</span>
      {[...series].reverse().map((one) => (
        <span key={one.key} className="flex items-center gap-2">
          <i
            className="size-2 rounded-[2px]"
            style={{ background: one.color }}
          />
          {one.name}
          <span className="num ml-auto">{format(one.values[index] ?? 0)}</span>
        </span>
      ))}
      <span className="flex items-center gap-2 border-line-2 border-t pt-[5px]">
        {t("usage.total")}
        <span className="num ml-auto">{format(total)}</span>
      </span>
    </div>
  );
}
