import type { ProjectDay } from "@felis/shared";
import { expect, test } from "vitest";
import { calendarOf, lastDays, levelOf } from "./activity-model.ts";

const day = (date: string, messages: number): ProjectDay => ({
  date,
  messages,
  turns: 0,
  tokens: 0,
  workMs: 0,
  topMemberId: null,
  linesAdded: 0,
  linesRemoved: 0,
});

test("the shades spread between the quietest and the busiest active day", () => {
  expect(levelOf(0, 10, 90)).toBe(0);
  expect(levelOf(10, 10, 90)).toBe(1);
  expect(levelOf(35, 10, 90)).toBe(2);
  expect(levelOf(60, 10, 90)).toBe(3);
  expect(levelOf(90, 10, 90)).toBe(4);
  expect(levelOf(5, 5, 5)).toBe(4);
});

test("the calendar ends today, starts on a Monday, and shades for the data it has", () => {
  // Friday 11 December 2026.
  const today = new Date("2026-12-11T10:00:00Z");
  const calendar = calendarOf(
    [day("2026-12-10", 4), day("2026-12-11", 40), day("2026-12-09", 20)],
    today,
    "messages",
  );
  const first = calendar.cells[0];
  const last = calendar.cells[calendar.cells.length - 1];
  expect(first).toMatchObject({ week: 0, weekday: 0, date: "2026-06-15" });
  expect(last).toMatchObject({ week: 25, weekday: 4, date: "2026-12-11" });
  expect([calendar.lowest, calendar.highest, calendar.total]).toEqual([
    4, 40, 64,
  ]);
  const levels = Object.fromEntries(
    calendar.cells.filter((c) => c.level > 0).map((c) => [c.date, c.level]),
  );
  expect(levels).toEqual({
    "2026-12-09": 2,
    "2026-12-10": 1,
    "2026-12-11": 4,
  });
  expect(calendar.record?.date).toBe("2026-12-11");
});

test("the last days keep quiet ones, in order", () => {
  const days = lastDays(
    [day("2026-12-11", 1)],
    new Date("2026-12-11T23:00:00Z"),
    3,
  );
  expect(days.map((d) => [d.date, d.day?.messages])).toEqual([
    ["2026-12-09", undefined],
    ["2026-12-10", undefined],
    ["2026-12-11", 1],
  ]);
});
