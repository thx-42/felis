import type { AgendaItem } from "@felis/shared";
import { expect, test } from "vitest";
import { foldSeries } from "./agenda-series.ts";

const at = (
  kind: AgendaItem["kind"],
  start: string,
  title = "Surveillance",
): AgendaItem => ({
  kind,
  title,
  start: new Date(start).toISOString(),
  end: null,
  ref: "w1",
  status: null,
  count: 1,
});

const hourly = (day: string, hours: number) =>
  Array.from({ length: hours }, (_, hour) =>
    at("routine", `${day}T${String(hour).padStart(2, "0")}:00:00+01:00`),
  );

test("an hourly routine becomes one item a day, counted from first to last", () => {
  const items = foldSeries(
    [...hourly("2026-12-08", 24), ...hourly("2026-12-09", 24)],
    "Europe/Paris",
  );
  expect(items).toHaveLength(2);
  expect(items[0]).toMatchObject({
    count: 24,
    start: "2026-12-07T23:00:00.000Z",
    end: "2026-12-08T22:00:00.000Z",
  });
  expect(items[0]?.hours).toHaveLength(24);
  expect(items[0]?.hours?.[1]).toEqual({
    start: "2026-12-08T00:00:00.000Z",
    count: 1,
  });
});

test("a few repeats, other entries and written events stay as they are", () => {
  const items = foldSeries(
    [
      ...hourly("2026-12-08", 4),
      at("planned", "2026-12-08T05:00:00+01:00", "Revue"),
      at("routine", "2026-12-08T06:00:00+01:00", "Autre"),
    ],
    "Europe/Paris",
  );
  expect(items.map((item) => item.count)).toEqual([1, 1, 1, 1, 1, 1]);
});

test("the day is the workspace's: around midnight in Paris, not in UTC", () => {
  // Every 20 minutes from 23:00 to 00:40 in Paris: three on each side of midnight.
  const night = Array.from({ length: 6 }, (_, index) =>
    at(
      "heartbeat",
      new Date(Date.UTC(2026, 11, 8, 22, index * 20)).toISOString(),
    ),
  );
  expect(foldSeries(night, "Europe/Paris")).toHaveLength(6);
  expect(foldSeries(night, "UTC")).toMatchObject([
    {
      count: 6,
      hours: [
        { start: "2026-12-08T22:00:00.000Z", count: 3 },
        { start: "2026-12-08T23:00:00.000Z", count: 3 },
      ],
    },
  ]);
});
