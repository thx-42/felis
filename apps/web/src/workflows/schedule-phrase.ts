import type { TFunction } from "i18next";

export type CronParts = {
  minute: string;
  hour: string;
  day: string;
  month: string;
  dayOfWeek: string;
};

export type Schedule =
  | { kind: "daily"; hour: number; minute: number; cron: string }
  | { kind: "weekdays"; hour: number; minute: number; cron: string }
  | { kind: "weekly"; day: number; hour: number; minute: number; cron: string }
  | {
      kind: "monthly";
      day: number;
      hour: number;
      minute: number;
      cron: string;
    }
  | { kind: "hourly"; minute: number; cron: string }
  | { kind: "everyMinutes"; step: number; cron: string }
  | { kind: "minutely"; cron: string }
  | { kind: "custom"; cron: string };

const WEEKDAY_OFFSETS = [7, 1, 2, 3, 4, 5, 6];

export function splitCron(cron: string): CronParts | undefined {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return undefined;
  const [minute = "", hour = "", day = "", month = "", dayOfWeek = ""] = fields;
  return { minute, hour, day, month, dayOfWeek };
}

export function joinCron(parts: CronParts): string {
  return [
    parts.minute,
    parts.hour,
    parts.day,
    parts.month,
    parts.dayOfWeek,
  ].join(" ");
}

function numberIn(value: string, min: number, max: number): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return parsed >= min && parsed <= max ? parsed : undefined;
}

function weekday(day: number): number {
  return ((day % 7) + 7) % 7;
}

export function describeCron(cron: string): Schedule {
  const parts = splitCron(cron);
  if (parts === undefined) return { kind: "custom", cron };
  const { minute, hour, day, month, dayOfWeek } = parts;
  const m = numberIn(minute, 0, 59);
  const h = numberIn(hour, 0, 23);
  const dom = numberIn(day, 1, 31);
  const dow = numberIn(dayOfWeek, 0, 7);
  const monthAny = month === "*";

  if (
    monthAny &&
    minute === "*" &&
    hour === "*" &&
    day === "*" &&
    dayOfWeek === "*"
  ) {
    return { kind: "minutely", cron };
  }
  const step = /^\*\/(\d+)$/.exec(minute);
  if (
    monthAny &&
    step !== null &&
    hour === "*" &&
    day === "*" &&
    dayOfWeek === "*"
  ) {
    const count = Number(step[1]);
    if (count === 1) return { kind: "minutely", cron };
    if (count >= 2 && count <= 59) {
      return { kind: "everyMinutes", step: count, cron };
    }
  }
  if (
    monthAny &&
    m !== undefined &&
    hour === "*" &&
    day === "*" &&
    dayOfWeek === "*"
  ) {
    return { kind: "hourly", minute: m, cron };
  }
  if (monthAny && m !== undefined && h !== undefined) {
    if (day === "*" && dayOfWeek === "*") {
      return { kind: "daily", hour: h, minute: m, cron };
    }
    if (day === "*" && /^(1-5|mon-fri)$/i.test(dayOfWeek)) {
      return { kind: "weekdays", hour: h, minute: m, cron };
    }
    if (day === "*" && dow !== undefined) {
      return { kind: "weekly", day: weekday(dow), hour: h, minute: m, cron };
    }
    if (dom !== undefined && dayOfWeek === "*") {
      return { kind: "monthly", day: dom, hour: h, minute: m, cron };
    }
  }
  return { kind: "custom", cron };
}

function timesOf(cron: string): { hour: number; minute: number } {
  const parts = splitCron(cron);
  const hour = parts ? numberIn(parts.hour, 0, 23) : undefined;
  const minute = parts ? numberIn(parts.minute, 0, 59) : undefined;
  return { hour: hour ?? 8, minute: minute ?? 0 };
}

export function weekdayName(day: number, language: string): string {
  const offset = WEEKDAY_OFFSETS[weekday(day)] ?? 1;
  const date = new Date(Date.UTC(2024, 0, offset));
  return new Intl.DateTimeFormat(language, {
    weekday: "long",
    timeZone: "UTC",
  }).format(date);
}

export function formatClock(
  hour: number,
  minute: number,
  t: TFunction<"workflows">,
  language: string,
): string {
  const paddedHour = language.startsWith("fr")
    ? String(hour)
    : String(hour).padStart(2, "0");
  const paddedMinute = String(minute).padStart(2, "0");
  return minute === 0
    ? t("clock.whole", { hour: paddedHour })
    : t("clock.minutes", { hour: paddedHour, minute: paddedMinute });
}

export function scheduleHeadline(
  cron: string,
  t: TFunction<"workflows">,
  language: string,
): string {
  const schedule = describeCron(cron);
  switch (schedule.kind) {
    case "daily":
      return t("schedule.headline.daily", {
        time: formatClock(schedule.hour, schedule.minute, t, language),
      });
    case "weekdays":
      return t("schedule.headline.weekdays", {
        time: formatClock(schedule.hour, schedule.minute, t, language),
      });
    case "weekly":
      return t("schedule.headline.weekly", {
        day: weekdayName(schedule.day, language),
        time: formatClock(schedule.hour, schedule.minute, t, language),
      });
    case "monthly":
      return t("schedule.headline.monthly", {
        day: schedule.day,
        time: formatClock(schedule.hour, schedule.minute, t, language),
      });
    case "hourly":
      if (schedule.minute === 0) return t("schedule.headline.hourlySharp");
      return t("schedule.headline.hourly", { minute: schedule.minute });
    case "everyMinutes":
      return t("schedule.headline.everyMinutes", { count: schedule.step });
    case "minutely":
      return t("schedule.headline.minutely");
    case "custom":
      return t("schedule.headline.custom", { cron: schedule.cron });
  }
}

export function setDaily(cron: string): string {
  const { hour, minute } = timesOf(cron);
  return joinCron({
    minute: String(minute),
    hour: String(hour),
    day: "*",
    month: "*",
    dayOfWeek: "*",
  });
}

/** Monday to Friday. */
export function setWeekdays(cron: string): string {
  const { hour, minute } = timesOf(cron);
  return `${minute} ${hour} * * 1-5`;
}

export function setWeekly(cron: string, day: number): string {
  const { hour, minute } = timesOf(cron);
  return joinCron({
    minute: String(minute),
    hour: String(hour),
    day: "*",
    month: "*",
    dayOfWeek: String(weekday(day)),
  });
}

export function setMonthly(cron: string, dayOfMonth: number): string {
  const { hour, minute } = timesOf(cron);
  const day = Math.max(1, Math.min(31, Math.trunc(dayOfMonth)));
  return joinCron({
    minute: String(minute),
    hour: String(hour),
    day: String(day),
    month: "*",
    dayOfWeek: "*",
  });
}

export function setDayOfMonth(cron: string, dayOfMonth: number): string {
  const { hour, minute } = timesOf(cron);
  return joinCron({
    minute: String(minute),
    hour: String(hour),
    day: String(Math.max(1, Math.min(31, Math.trunc(dayOfMonth)))),
    month: "*",
    dayOfWeek: "*",
  });
}

export function setTime(cron: string, hour: number, minute: number): string {
  const parts = splitCron(cron) ?? {
    minute: "0",
    hour: "8",
    day: "*",
    month: "*",
    dayOfWeek: "*",
  };
  return joinCron({
    ...parts,
    minute: String(Math.max(0, Math.min(59, Math.trunc(minute)))),
    hour: String(Math.max(0, Math.min(23, Math.trunc(hour)))),
  });
}

export function setHourly(minute: number): string {
  const m = Math.max(0, Math.min(59, Math.trunc(minute)));
  return joinCron({
    minute: String(m),
    hour: "*",
    day: "*",
    month: "*",
    dayOfWeek: "*",
  });
}

export function setEveryMinutes(step: number): string {
  const count = Math.max(2, Math.min(59, Math.trunc(step)));
  return joinCron({
    minute: `*/${count}`,
    hour: "*",
    day: "*",
    month: "*",
    dayOfWeek: "*",
  });
}

export function setMinutely(): string {
  return joinCron({
    minute: "*",
    hour: "*",
    day: "*",
    month: "*",
    dayOfWeek: "*",
  });
}
