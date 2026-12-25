import { type ChartColor, chartColor, ditherFill } from "../../ui/dither.tsx";
import { ChartFrame } from "./chart-frame.tsx";

export type Segment = { label: string; value: number; color: ChartColor };

/** One bar cut into parts, each a dithered block with its own colour. */
export function SegmentedBar({ segments }: { segments: readonly Segment[] }) {
  const total = segments.reduce((sum, part) => sum + part.value, 0);
  let at = 0;
  return (
    <ChartFrame>
      {(tip) => (
        <svg
          viewBox="0 0 400 20"
          role="img"
          aria-label={segments.map((s) => `${s.label} ${s.value}`).join(", ")}
          className="mt-2 block w-full"
        >
          {total === 0 ? (
            <rect width={400} height={20} rx={4} fill="var(--raised)" />
          ) : null}
          {segments.map((part) => {
            const x = (at / total) * 400;
            const width = (part.value / total) * 400;
            at += part.value;
            if (part.value === 0) return null;
            return (
              <rect
                key={part.label}
                x={x}
                width={Math.max(2, width - 2)}
                height={20}
                rx={4}
                fill={ditherFill(
                  part.color,
                  part.color === chartColor.warn ? 16 : 9,
                )}
                stroke={part.color}
                onPointerMove={(event) =>
                  tip.show(event, `${part.label} : ${part.value}`)
                }
                onPointerLeave={tip.hide}
              />
            );
          })}
        </svg>
      )}
    </ChartFrame>
  );
}

/** Rows of a name, a dithered bar and a figure; the longest takes the whole width. */
export function RowBars({
  rows,
}: {
  rows: readonly {
    label: string;
    value: number;
    text: string;
    color: ChartColor;
  }[];
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="flex flex-col gap-[8px]">
      {rows.map((row) => (
        <li
          key={row.label}
          className="flex items-center gap-[13px] text-[13px]"
        >
          <span className="w-28 flex-none truncate text-ink-2">
            {row.label}
          </span>
          <svg
            viewBox="0 0 100 14"
            preserveAspectRatio="none"
            className="h-3.5 min-w-0 flex-1"
            aria-hidden="true"
          >
            <rect
              width={Math.max(1, (row.value / max) * 100)}
              height={14}
              rx={2}
              fill={ditherFill(row.color, 9)}
              stroke={row.color}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span className="w-16 flex-none text-right text-ink-3">
            {row.text}
          </span>
        </li>
      ))}
    </ul>
  );
}
