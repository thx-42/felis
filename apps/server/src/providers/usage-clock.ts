/** A calendar day; month from 0, as in Date. */
export type Civil = { year: number; month: number; day: number };

/** An instant read on a wall clock: weekday 0 is Monday. */
export type Wall = Civil & { hour: number; minute: number; weekday: number };

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const formats = new Map<string, Intl.DateTimeFormat>();

function formatIn(timezone: string): Intl.DateTimeFormat {
  let format = formats.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
      hourCycle: "h23",
    });
    formats.set(timezone, format);
  }
  return format;
}

/** What a clock in `timezone` shows at `at`. */
export function wallOf(at: Date, timezone: string): Wall {
  const parts = formatIn(timezone).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((one) => one.type === type)?.value ?? "";
  return {
    year: Number(part("year")),
    month: Number(part("month")) - 1,
    day: Number(part("day")),
    hour: Number(part("hour")),
    minute: Number(part("minute")),
    weekday: weekdays.indexOf(part("weekday")),
  };
}

/** The calendar day `days` after `from` (or before, when negative). */
export function addDays(from: Civil, days: number): Civil {
  const at = new Date(Date.UTC(from.year, from.month, from.day + days));
  return {
    year: at.getUTCFullYear(),
    month: at.getUTCMonth(),
    day: at.getUTCDate(),
  };
}

/** The instant a day begins in `timezone`. */
export function dayStart(day: Civil, timezone: string): Date {
  return instantAt(Date.UTC(day.year, day.month, day.day), timezone);
}

/**
 * The instant a clock in `timezone` shows what a clock in UTC shows at
 * `target` (twice adjusted, for summer time).
 */
export function instantAt(target: number, timezone: string): Date {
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
