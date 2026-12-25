import { useId } from "react";
import { type ChartColor, ditherFill } from "../../ui/dither.tsx";
import { ChartFrame } from "./chart-frame.tsx";

export type Point = { at: number; value: number };

const W = 400;
const H = 110;
const BASE = 94;

/** A curve with its area dithered, lightest at the bottom, and a hover on each reading. */
export function AreaChart({
  points,
  max,
  color,
  format,
  from,
  to,
}: {
  points: readonly Point[];
  max: number;
  color: ChartColor;
  format: (value: number) => string;
  from: string;
  to: string;
}) {
  const clip = useId();
  const first = points[0]?.at ?? 0;
  const span = Math.max(1, (points[points.length - 1]?.at ?? 0) - first);
  const x = (at: number) => ((at - first) / span) * W;
  const y = (value: number) => BASE - (Math.min(value, max) / max) * (BASE - 6);
  const line = points.map((p) => `${x(p.at)},${y(p.value)}`).join(" ");
  const top = y(Math.max(0, ...points.map((p) => p.value)));
  return (
    <ChartFrame>
      {(tip) => (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${from} → ${to}`}
          className="mt-[13px] block w-full overflow-visible"
        >
          <title>{`${from} → ${to}`}</title>
          <clipPath id={clip}>
            <polygon points={`0,${BASE} ${line} ${W},${BASE}`} />
          </clipPath>
          <g clipPath={`url(#${clip})`}>
            {[11, 9, 7, 5, 3].map((density, index) => (
              <rect
                key={density}
                x={0}
                width={W}
                y={top + (index * (BASE - top)) / 5}
                height={(BASE - top) / 5 + 1}
                fill={ditherFill(color, density)}
              />
            ))}
          </g>
          <polyline
            points={line}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <line x1={0} x2={W} y1={BASE} y2={BASE} stroke="var(--line-2)" />
          <text x={0} y={H - 2} className="fill-ink-3 text-[10px]">
            {from}
          </text>
          <text
            x={W}
            y={H - 2}
            textAnchor="end"
            className="fill-ink-3 text-[10px]"
          >
            {to}
          </text>
          {points.map((point) => (
            <rect
              key={point.at}
              x={x(point.at) - W / points.length / 2}
              y={0}
              width={Math.max(4, W / points.length)}
              height={BASE}
              fill="transparent"
              onPointerMove={(event) => tip.show(event, format(point.value))}
              onPointerLeave={tip.hide}
            />
          ))}
        </svg>
      )}
    </ChartFrame>
  );
}
