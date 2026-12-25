import type { AgendaItem } from "@felis/shared";
import { expect, test } from "vitest";
import {
  countAutomations,
  itemsByDay,
  layoutDay,
  rangeOf,
  shiftCursor,
  splitAutomations,
  unfoldHours,
} from "./range.ts";

const at = (date: Date, title: string, minutes?: number): AgendaItem => ({
  kind: "routine",
  title,
  start: date.toISOString(),
  end:
    minutes === undefined
      ? null
      : new Date(date.getTime() + minutes * 60_000).toISOString(),
  ref: null,
  status: null,
  count: 1,
});

test("a week runs Monday to Sunday and a month fills whole weeks", () => {
  const friday = new Date(2026, 11, 11, 15);
  const week = rangeOf("week", friday);
  expect(week.days.map((day) => day.getDate())).toEqual([
    7, 8, 9, 10, 11, 12, 13,
  ]);
  const month = rangeOf("month", friday);
  expect(month.days).toHaveLength(35);
  expect([month.start.getMonth(), month.start.getDate()]).toEqual([10, 30]);
  expect(rangeOf("day", friday).days).toHaveLength(1);
});

test("moving the cursor steps by a month, a week or a day", () => {
  const cursor = new Date(2026, 11, 31);
  expect(shiftCursor("month", cursor, 1).getMonth()).toBe(0);
  expect(shiftCursor("week", cursor, -1).getDate()).toBe(24);
  expect(shiftCursor("day", cursor, 1).getFullYear()).toBe(2027);
});

test("items fall in their day, sorted", () => {
  const { days } = rangeOf("week", new Date(2026, 11, 11));
  const result = itemsByDay(days, [
    at(new Date(2026, 11, 11, 9), "b"),
    at(new Date(2026, 11, 11, 8), "a"),
    at(new Date(2026, 11, 13, 23, 59), "sunday"),
    at(new Date(2026, 11, 14, 0, 1), "next week"),
  ]);
  expect(result[4]?.items.map((item) => item.title)).toEqual(["a", "b"]);
  expect(
    result.flatMap((entry) => entry.items.map((item) => item.title)),
  ).not.toContain("next week");
});

test("an item crossing midnight shows on each day it covers, clipped", () => {
  const { days } = rangeOf("week", new Date(2026, 11, 11));
  const trip: AgendaItem = {
    ...at(new Date(2026, 11, 11, 10), "trip"),
    end: new Date(2026, 11, 13, 12).toISOString(),
  };
  const result = itemsByDay(days, [trip]);
  const counts = result.map((entry) => entry.items.length);
  expect(counts).toEqual([0, 0, 0, 0, 1, 1, 1]);
  expect(result[4]?.items[0]?.title).toBe("trip");
  expect(layoutDay(days[4] as Date, result[4]?.items ?? [])[0]).toMatchObject({
    top: 600,
    height: 840,
  });
  expect(layoutDay(days[5] as Date, result[5]?.items ?? [])[0]).toMatchObject({
    top: 0,
    height: 1440,
  });
  expect(layoutDay(days[6] as Date, result[6]?.items ?? [])[0]).toMatchObject({
    top: 0,
    height: 720,
  });
});

test("overlapping items share the width, others keep it whole", () => {
  const day = new Date(2026, 11, 11);
  const placed = layoutDay(day, [
    at(new Date(2026, 11, 11, 9), "a", 60),
    at(new Date(2026, 11, 11, 9, 30), "b", 60),
    at(new Date(2026, 11, 11, 12), "c"),
  ]);
  expect(placed.map(({ lane, lanes }) => [lane, lanes])).toEqual([
    [0, 2],
    [1, 2],
    [0, 1],
  ]);
  expect(placed[2]).toMatchObject({ top: 720, height: 30 });
});

test("automations step aside while the real events keep their chips", () => {
  const day = new Date(2026, 11, 11);
  const run = { ...at(day, "Surveillance"), count: 72 };
  const event: AgendaItem = { ...at(day, "Revue"), kind: "planned" };
  const heart: AgendaItem = { ...at(day, "Pixel"), kind: "heartbeat" };
  const result = splitAutomations([run, event, heart]);
  expect(result.shown).toEqual([event]);
  expect(result.automations.map((item) => item.kind)).toEqual([
    "routine",
    "heartbeat",
  ]);
  expect(countAutomations([run, event, heart])).toBe(73);
});

test("an event sits at its hour on the day the clocks change", () => {
  const zone = process.env.TZ;
  process.env.TZ = "Europe/Paris";
  try {
    const day = new Date(2026, 2, 29);
    const [placed] = layoutDay(day, [at(new Date(2026, 2, 29, 10), "a", 60)]);
    expect(placed).toMatchObject({ top: 600, height: 60 });
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("on the time grid, an hourly series starts at each of its hours", () => {
  const day = new Date(2026, 11, 24);
  const hours = [3, 4, 5].map((hour) => ({
    start: new Date(2026, 11, 24, hour).toISOString(),
    count: 1,
  }));
  const series = {
    ...at(day, "Météo"),
    start: hours[0]?.start ?? "",
    end: hours[2]?.start ?? null,
    count: 3,
    hours,
  };
  const placed = layoutDay(day, unfoldHours([series]));
  expect(placed.map(({ top, height, lanes }) => [top, height, lanes])).toEqual([
    [180, 30, 1],
    [240, 30, 1],
    [300, 30, 1],
  ]);
});
