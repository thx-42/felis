import { wallOf } from "../providers/usage-clock.ts";

function parseDay(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    [year, month, day].some(Number.isNaN)
  ) {
    throw new RangeError(`Invalid day: ${date}`);
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar day: ${date}`);
  }
  return { year, month: month - 1, day };
}

/** The day `days` after `date` (or before, when negative), as YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  const { year, month, day } = parseDay(date);
  return new Date(Date.UTC(year, month, day + days)).toISOString().slice(0, 10);
}

/** The instant at `hour` o'clock in `timezone` on `date`, summer time included. */
export function localTime(date: string, hour: number, timezone: string): Date {
  const { year, month, day } = parseDay(date);
  const target = Date.UTC(year, month, day, hour);
  let guess = target;
  for (let pass = 0; pass < 2; pass += 1) {
    const wall = wallOf(new Date(guess), timezone);
    const shown = Date.UTC(
      wall.year,
      wall.month,
      wall.day,
      wall.hour,
      wall.minute,
    );
    guess += target - shown;
  }
  return new Date(guess);
}
