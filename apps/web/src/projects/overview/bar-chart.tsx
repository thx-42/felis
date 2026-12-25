import { type ChartColor, ditherFill } from "../../ui/dither.tsx";
import { ChartFrame, type Tip } from "./chart-frame.tsx";

export type Bar = {
  label: string;
  /** What the tooltip says of the day. */
  text: string;
  /** From the baseline outward; a part `below` goes under it. */
  parts: { value: number; color: ChartColor; below?: boolean }[];
};

const W = 400;

const total = (bar: Bar, below: boolean) =>
  bar.parts
    .filter((part) => Boolean(part.below) === below)
    .reduce((sum, part) => sum + part.value, 0);

function Column({
  bar,
  x,
  slot,
  width,
  base,
  scale,
  height,
  tip,
  labelled,
}: {
  bar: Bar;
  x: number;
  slot: number;
  width: number;
  base: number;
  scale: number;
  height: number;
  tip: Tip;
  labelled: boolean;
}) {
  let above = base;
  let under = base;
  return (
    <g
      onPointerMove={(event) => tip.show(event, bar.text)}
      onPointerLeave={tip.hide}
    >
      <rect
        x={x - (slot - width) / 2}
        y={0}
        width={slot}
        height={height - 16}
        fill="transparent"
      />
      {bar.parts.map((part) => {
        const h = part.value * scale;
        if (h <= 0) return null;
        const y = part.below ? under : above - h;
        if (part.below) under += h + 1;
        else above -= h + 1;
        return (
          <rect
            key={`${part.color}-${part.below ? "d" : "u"}`}
            x={x}
            y={y}
            width={width}
            height={h}
            rx={3}
            fill={ditherFill(part.color, 9)}
            stroke={part.color}
          />
        );
      })}
      {labelled ? (
        <text
          x={x + width / 2}
          y={height - 3}
          textAnchor="middle"
          className="fill-ink-3 text-[10px]"
        >
          {bar.label}
        </text>
      ) : null}
    </g>
  );
}

/** One bar a day, dithered with a solid edge; stacked, or split around a baseline. */
export function BarChart({
  bars,
  height = 120,
}: {
  bars: readonly Bar[];
  height?: number;
}) {
  const up = Math.max(1, ...bars.map((bar) => total(bar, false)));
  const down = Math.max(0, ...bars.map((bar) => total(bar, true)));
  const scale = (height - 22) / (up + down);
  const base = up * scale + 4;
  const slot = W / Math.max(1, bars.length);
  const width = Math.min(24, slot - 6);
  return (
    <ChartFrame>
      {(tip) => (
        <svg
          viewBox={`0 0 ${W} ${height}`}
          role="img"
          aria-label={bars.map((bar) => `${bar.label} ${bar.text}`).join(", ")}
          className="mt-[13px] block w-full overflow-visible"
        >
          <line x1={0} x2={W} y1={base} y2={base} stroke="var(--line-2)" />
          {bars.map((bar, index) => (
            <Column
              key={bar.label}
              bar={bar}
              x={index * slot + (slot - width) / 2}
              slot={slot}
              width={width}
              base={base}
              scale={scale}
              height={height}
              tip={tip}
              labelled={index % 2 === 1}
            />
          ))}
        </svg>
      )}
    </ChartFrame>
  );
}
