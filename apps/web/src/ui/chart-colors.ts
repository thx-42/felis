/** The chart palette, backed by theme tokens so light and dark surfaces both stay readable. */
export const chartColor = {
  accent: "var(--accent)",
  teal: "var(--human)",
  plum: "var(--chart-plum, #b0489a)",
  ok: "var(--ok)",
  warn: "var(--warn)",
  muted: "var(--ink-3)",
} as const;

export type ChartColor = (typeof chartColor)[keyof typeof chartColor];
