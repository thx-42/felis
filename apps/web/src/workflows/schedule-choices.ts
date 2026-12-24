import type { TFunction } from "i18next";
import type { PhraseChoice, PhrasePanel } from "./phrase-bits.tsx";
import {
  formatClock,
  type Schedule,
  setDaily,
  setDayOfMonth,
  setEveryMinutes,
  setHourly,
  setMinutely,
  setMonthly,
  setTime,
  setWeekdays,
  setWeekly,
  weekdayName,
} from "./schedule-phrase.ts";

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const TIME_PRESETS = [
  [7, 0],
  [7, 30],
  [8, 0],
  [9, 0],
  [12, 0],
  [18, 0],
  [20, 0],
] as const;
const STEP_PRESETS = [5, 10, 15, 30] as const;
const MINUTE_PRESETS = [0, 15, 30, 45] as const;
const MONTH_DAYS = [1, 8, 15, 22] as const;

function withCurrent<T>(
  presets: readonly T[],
  current: T,
  same: (a: T, b: T) => boolean,
): T[] {
  return presets.some((entry) => same(entry, current))
    ? [...presets]
    : [...presets, current];
}

function whenChoices(
  schedule: Schedule,
  cron: string,
  t: TFunction<"workflows">,
  language: string,
  pick: (next: string) => void,
): PhraseChoice[] {
  const choices: PhraseChoice[] = [
    {
      id: "daily",
      label: t("schedule.choice.daily"),
      current: schedule.kind === "daily",
      onPick: () => pick(setDaily(cron)),
    },
    {
      id: "weekdays",
      label: t("schedule.choice.weekdays"),
      current: schedule.kind === "weekdays",
      onPick: () => pick(setWeekdays(cron)),
    },
    ...WEEK_ORDER.map((day) => ({
      id: `weekly-${day}`,
      label: t("schedule.choice.weekly", {
        day: weekdayName(day, language),
      }),
      current: schedule.kind === "weekly" && schedule.day === day,
      onPick: () => pick(setWeekly(cron, day)),
    })),
    {
      id: "monthly",
      label: t("schedule.choice.monthly"),
      current: schedule.kind === "monthly",
      onPick: () =>
        pick(setMonthly(cron, schedule.kind === "monthly" ? schedule.day : 1)),
    },
    {
      id: "hourly",
      label: t("schedule.choice.hourly"),
      current: schedule.kind === "hourly",
      onPick: () =>
        pick(setHourly(schedule.kind === "hourly" ? schedule.minute : 0)),
    },
    ...withCurrent(
      STEP_PRESETS,
      schedule.kind === "everyMinutes" ? schedule.step : 5,
      (a, b) => a === b,
    ).map((step) => ({
      id: `every-${step}`,
      label: t("schedule.choice.everyMinutes", { count: step }),
      current: schedule.kind === "everyMinutes" && schedule.step === step,
      onPick: () => pick(setEveryMinutes(step)),
    })),
    {
      id: "minutely",
      label: t("schedule.choice.minutely"),
      current: schedule.kind === "minutely",
      onPick: () => pick(setMinutely()),
    },
  ];
  return choices;
}

function timeChoices(
  schedule: Schedule,
  cron: string,
  t: TFunction<"workflows">,
  language: string,
  pick: (next: string) => void,
): PhraseChoice[] {
  const timed =
    schedule.kind === "daily" ||
    schedule.kind === "weekdays" ||
    schedule.kind === "weekly" ||
    schedule.kind === "monthly";
  const current: readonly [number, number] = timed
    ? [schedule.hour, schedule.minute]
    : [8, 0];
  const times = withCurrent(
    TIME_PRESETS,
    current,
    ([h1, m1], [h2, m2]) => h1 === h2 && m1 === m2,
  ).sort(([h1, m1], [h2, m2]) => h1 * 60 + m1 - (h2 * 60 + m2));
  return times.map(([hour, minute]) => ({
    id: `time-${hour}-${minute}`,
    label: formatClock(hour, minute, t, language),
    current: hour === current[0] && minute === current[1],
    onPick: () => pick(setTime(cron, hour, minute)),
  }));
}

function dayChoices(
  schedule: Schedule,
  cron: string,
  t: TFunction<"workflows">,
  pick: (next: string) => void,
): PhraseChoice[] {
  const current = schedule.kind === "monthly" ? schedule.day : 1;
  return withCurrent(MONTH_DAYS, current, (a, b) => a === b).map((day) => ({
    id: `day-${day}`,
    label: t("schedule.choice.dayOfMonth", { day }),
    current: day === current,
    onPick: () => pick(setDayOfMonth(cron, day)),
  }));
}

function minuteChoices(
  schedule: Schedule,
  t: TFunction<"workflows">,
  pick: (next: string) => void,
): PhraseChoice[] {
  const current = schedule.kind === "hourly" ? schedule.minute : 0;
  return withCurrent(MINUTE_PRESETS, current, (a, b) => a === b).map(
    (minute) => ({
      id: `minute-${minute}`,
      label: t("schedule.minuteOption", { minute }),
      current: minute === current,
      onPick: () => pick(setHourly(minute)),
    }),
  );
}

/** What asking about one word of the schedule offers. */
export function schedulePanel({
  open,
  schedule,
  cron,
  language,
  t,
  draft,
  setDraft,
  pick,
}: {
  open: string | undefined;
  schedule: Schedule;
  cron: string;
  language: string;
  t: TFunction<"workflows">;
  draft: string;
  setDraft: (value: string) => void;
  pick: (next: string) => void;
}): PhrasePanel | undefined {
  switch (open) {
    case "when":
      return {
        question: t("schedule.question.when"),
        choices: whenChoices(schedule, cron, t, language, pick),
      };
    case "time":
      return {
        question: t("schedule.question.time"),
        choices: timeChoices(schedule, cron, t, language, pick),
      };
    case "day":
      return {
        question: t("schedule.question.dayOfMonth"),
        choices: dayChoices(schedule, cron, t, pick),
      };
    case "minute":
      return {
        question: t("schedule.question.minute"),
        choices: minuteChoices(schedule, t, pick),
      };
    case "cron":
      return {
        question: t("schedule.question.cron"),
        input: {
          label: t("forms.schedule.cron"),
          value: draft,
          onChange: setDraft,
          applyLabel: t("schedule.applyCron"),
          applyDisabled: draft.trim() === "",
          onApply: () => pick(draft.trim() || cron),
        },
      };
    default:
      return undefined;
  }
}
