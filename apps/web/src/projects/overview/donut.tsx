import { chartColor, ditherFill } from "../../ui/dither.tsx";
import { ChartFrame } from "./chart-frame.tsx";

const R = 48;
const C = 2 * Math.PI * R;

/** How much of a whole is used, as a ring: the used part dithered, the free part left dark. */
export function Donut({
  used,
  total,
  centre,
  caption,
  say,
}: {
  used: number;
  total: number;
  centre: string;
  caption: string;
  say: string;
}) {
  const share = total <= 0 ? 0 : Math.min(1, used / total);
  return (
    <ChartFrame className="shrink-0">
      {(tip) => (
        <svg
          viewBox="0 0 120 120"
          role="img"
          aria-label={say}
          className="size-[132px]"
        >
          <circle
            cx={60}
            cy={60}
            r={R}
            fill="none"
            stroke="var(--raised)"
            strokeWidth={18}
          />
          <circle
            cx={60}
            cy={60}
            r={R}
            fill="none"
            stroke={ditherFill(chartColor.accent, 11)}
            strokeWidth={18}
            strokeDasharray={`${Math.max(0, share * C - 2)} ${C}`}
            transform="rotate(-90 60 60)"
            onPointerMove={(event) => tip.show(event, say)}
            onPointerLeave={tip.hide}
          />
          <text
            x={60}
            y={58}
            textAnchor="middle"
            className="fill-ink text-[20px] font-semibold"
          >
            {centre}
          </text>
          <text
            x={60}
            y={74}
            textAnchor="middle"
            className="fill-ink-3 text-[11px]"
          >
            {caption}
          </text>
        </svg>
      )}
    </ChartFrame>
  );
}
