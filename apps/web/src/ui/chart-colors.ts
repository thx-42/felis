/** The chart palette, checked for colour-blind readers against the dark surface. */
export const chartColor = {
  accent: "#7b93ff",
  teal: "#1fa39a",
  plum: "#b0489a",
  ok: "#4ade80",
  warn: "#fbbf24",
  muted: "#85858e",
} as const;

export type ChartColor = (typeof chartColor)[keyof typeof chartColor];
