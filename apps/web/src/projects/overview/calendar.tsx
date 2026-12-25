import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type ChartColor, chartColor, ditherFill } from "../../ui/dither.tsx";
import type { Calendar, Cell } from "./activity-model.ts";
import { ChartFrame } from "./chart-frame.tsx";

/** The density of each shade, 0 being an empty square. */
export const shadeDensity = [0, 3, 7, 11, 16] as const;

const STEP = 28.5;
const LEFT = 34;
const TOP = 18;

/** One square a day, six months; denser dots for a busier day, like GitHub's contributions. */
export function CalendarChart({
  calendar,
  colorOf,
  say,
}: {
  calendar: Calendar;
  /** The colour of a day; the accent unless colours tell who. */
  colorOf?: (cell: Cell) => ChartColor;
  say: (cell: Cell) => string;
}) {
  const { i18n } = useTranslation("projects");
  const box = useRef<HTMLDivElement>(null);
  // The latest weeks are the ones to see first on a narrow screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls once, when the calendar first has cells
  useEffect(() => {
    if (box.current) box.current.scrollLeft = box.current.scrollWidth;
  }, [calendar.cells.length > 0]);
  const month = new Intl.DateTimeFormat(i18n.language, { month: "short" });
  const seen = new Set<string>();
  return (
    <ChartFrame>
      {(tip) => (
        <div ref={box} className="overflow-x-auto pb-[5px]">
          <svg
            viewBox={`0 0 ${LEFT + 26 * STEP} 124`}
            role="img"
            aria-label={calendar.cells.map(say).join(", ")}
            className="mt-2 block min-w-[760px] w-full"
          >
            {calendar.cells.map((cell) => {
              const x = LEFT + cell.week * STEP;
              const y = TOP + cell.weekday * 15;
              const name = month.format(new Date(`${cell.date}T12:00:00Z`));
              const label =
                cell.weekday === 0 && !seen.has(name) ? name : undefined;
              if (label) seen.add(label);
              return (
                <g key={cell.date}>
                  <rect
                    x={x}
                    y={y}
                    width={25}
                    height={12}
                    rx={3}
                    fill="var(--raised)"
                  />
                  <rect
                    x={x}
                    y={y}
                    width={25}
                    height={12}
                    rx={3}
                    fill={
                      cell.level === 0
                        ? "none"
                        : ditherFill(
                            colorOf?.(cell) ?? chartColor.accent,
                            shadeDensity[cell.level] ?? 16,
                          )
                    }
                    onPointerMove={(event) => tip.show(event, say(cell))}
                    onPointerLeave={tip.hide}
                  />
                  {label ? (
                    <text x={x} y={11} className="fill-ink-3 text-[10px]">
                      {label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </ChartFrame>
  );
}
