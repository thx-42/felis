import type { ProjectDay } from "@felis/shared";

export const metrics = ["messages", "lines", "who", "turns", "tokens"] as const;
export type Metric = (typeof metrics)[number];

const dayMs = 24 * 60 * 60 * 1000;

/** What a day counts for a measure: for « who », the time worked. */
export function measureOf(day: ProjectDay | undefined, metric: Metric): number {
  if (day === undefined) return 0;
  switch (metric) {
    case "messages":
      return day.messages;
    case "lines":
      return day.linesAdded + day.linesRemoved;
    case "who":
      return day.workMs;
    case "turns":
      return day.turns;
    case "tokens":
      return day.tokens;
  }
}

/**
 * The shade of a day, 0 for nothing then 1 to 4 spread between the quietest and
 * the busiest day that had any activity: the scale follows the data.
 */
export function levelOf(
  value: number,
  lowest: number,
  highest: number,
): number {
  if (value <= 0) return 0;
  if (highest <= lowest) return 4;
  return (
    1 + Math.min(3, Math.floor(((value - lowest) / (highest - lowest)) * 4))
  );
}

export type Cell = {
  date: string;
  /** Column, from the oldest week. */
  week: number;
  /** Row, 0 for Monday. */
  weekday: number;
  day: ProjectDay | undefined;
  level: number;
};

export type Calendar = {
  cells: Cell[];
  lowest: number;
  highest: number;
  total: number;
  /** The busiest day, if any. */
  record: ProjectDay | undefined;
};

const isoDay = (time: number): string =>
  new Date(time).toISOString().slice(0, 10);

/** The last `weeks` weeks up to today, one cell a day, shaded for one measure. */
export function calendarOf(
  days: readonly ProjectDay[],
  today: Date,
  metric: Metric,
  weeks = 26,
): Calendar {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const todayStart = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  const mondayOffset = (new Date(todayStart).getUTCDay() + 6) % 7;
  const start = todayStart - (mondayOffset + (weeks - 1) * 7) * dayMs;
  const active = days.map((day) => measureOf(day, metric)).filter((v) => v > 0);
  const lowest = active.length === 0 ? 0 : Math.min(...active);
  const highest = active.length === 0 ? 0 : Math.max(...active);
  const cells: Cell[] = [];
  for (let index = 0; index < weeks * 7; index++) {
    const time = start + index * dayMs;
    if (time > todayStart) break;
    const date = isoDay(time);
    const day = byDate.get(date);
    cells.push({
      date,
      week: Math.floor(index / 7),
      weekday: index % 7,
      day,
      level: levelOf(measureOf(day, metric), lowest, highest),
    });
  }
  const record = days.find(
    (day) => measureOf(day, metric) === highest && highest > 0,
  );
  return {
    cells,
    lowest,
    highest,
    total: active.reduce((sum, value) => sum + value, 0),
    record,
  };
}

/** The last `count` days up to today, a quiet one included. */
export function lastDays(
  days: readonly ProjectDay[],
  today: Date,
  count = 14,
): { date: string; day: ProjectDay | undefined }[] {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const end = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  return Array.from({ length: count }, (_, index) => {
    const date = isoDay(end - (count - 1 - index) * dayMs);
    return { date, day: byDate.get(date) };
  });
}
