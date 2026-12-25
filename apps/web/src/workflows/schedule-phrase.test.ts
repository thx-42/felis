import { expect, test } from "vitest";
import { i18n } from "../i18n/i18n.ts";
import {
  describeCron,
  scheduleHeadline,
  setDaily,
  setDayOfMonth,
  setEveryMinutes,
  setHourly,
  setMinutely,
  setMonthly,
  setTime,
  setWeekdays,
  setWeekly,
} from "./schedule-phrase.ts";

test("reads the common schedules, and anything else as cron", () => {
  expect(describeCron("0 8 * * 1")).toMatchObject({
    kind: "weekly",
    day: 1,
    hour: 8,
    minute: 0,
  });
  expect(describeCron("30 7 * * *")).toMatchObject({
    kind: "daily",
    hour: 7,
    minute: 30,
  });
  expect(describeCron(setWeekdays("30 7 * * 1"))).toMatchObject({
    kind: "weekdays",
    hour: 7,
    minute: 30,
  });
  expect(describeCron("0 3 12 * *")).toMatchObject({
    kind: "monthly",
    day: 12,
  });
  expect(describeCron("15 * * * *")).toMatchObject({
    kind: "hourly",
    minute: 15,
  });
  expect(describeCron("*/10 * * * *")).toMatchObject({
    kind: "everyMinutes",
    step: 10,
  });
  expect(describeCron("* * * * *")).toMatchObject({ kind: "minutely" });
  expect(describeCron("0 8 1,15 * *")).toMatchObject({ kind: "custom" });
});

test("writes back the words of a schedule as a cron", () => {
  expect(setDaily("0 8 * * 1")).toBe("0 8 * * *");
  expect(setWeekly("0 8 * * *", 3)).toBe("0 8 * * 3");
  expect(setTime("0 8 * * 1", 18, 30)).toBe("30 18 * * 1");
  expect(setMonthly("0 8 * * *", 15)).toBe("0 8 15 * *");
  expect(setDayOfMonth("0 8 1 * *", 22)).toBe("0 8 22 * *");
  expect(setHourly(15)).toBe("15 * * * *");
  expect(setEveryMinutes(10)).toBe("*/10 * * * *");
  expect(setMinutely()).toBe("* * * * *");
});

test("says a schedule as a sentence in French and English", () => {
  const fr = i18n.getFixedT("fr", "workflows");
  const en = i18n.getFixedT("en", "workflows");
  expect(scheduleHeadline("0 8 * * 1", fr, "fr")).toBe("Chaque lundi à 8 h");
  expect(scheduleHeadline("30 7 * * *", fr, "fr")).toBe("Chaque jour à 7 h 30");
  expect(scheduleHeadline("0 3 12 * *", fr, "fr")).toBe(
    "Chaque mois le 12 à 3 h",
  );
  expect(scheduleHeadline("0 8 * * 1", en, "en")).toBe("Every Monday at 08:00");
  expect(scheduleHeadline("*/10 * * * *", en, "en")).toBe("Every 10 min");
});
