import type { CSSProperties } from "react";

import { type ChartColor, chartColor } from "./chart-colors.ts";

export { type ChartColor, chartColor };

/** How many of the 16 cells of an ordered-dither block are painted, a shade each. */
export const densities = [3, 5, 7, 9, 11] as const;
export type Density = (typeof densities)[number];

const bayer = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** Letters and digits only: a parenthesis, as in `var(--ok)`, would end the `url(#…)`. */
const idOf = (color: string, density: number) =>
  `dither-${color.replaceAll(/[^\w]+/g, "-")}-${density}`;

/** A fill that is `color` dithered at that density; 16 is the colour itself. */
export function ditherFill(color: string, density: number): string {
  return density >= 16 ? color : `url(#${idOf(color, density)})`;
}

/** The same shade as a CSS background, for a legend. */
export function swatchStyle(color: string, density: number): CSSProperties {
  if (density >= 16) return { background: color };
  const size = density > 9 ? 3 : density > 5 ? 4 : 6;
  return {
    background: `repeating-conic-gradient(${color} 0 25%, var(--raised) 0 50%) 0 0 / ${size}px ${size}px`,
  };
}

/**
 * The dither patterns, defined once per page (a pattern is found by its id in
 * the whole document). Every chart uses `ditherFill`.
 */
export function DitherDefs() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      className="pointer-events-none absolute"
    >
      <defs>
        {Object.values(chartColor).flatMap((color) =>
          densities.map((density) => (
            <pattern
              key={idOf(color, density)}
              id={idOf(color, density)}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
            >
              {bayer.flatMap((row, y) =>
                row.map((threshold, x) =>
                  threshold < density ? (
                    <rect
                      key={threshold}
                      x={x * 2}
                      y={y * 2}
                      width="2"
                      height="2"
                      fill={color}
                    />
                  ) : null,
                ),
              )}
            </pattern>
          )),
        )}
      </defs>
    </svg>
  );
}
