import { expect, test } from "vitest";
import { addDays, dayStart, wallOf } from "./usage-clock.ts";

test("reads an instant on the workspace's clock, not the server's", () => {
  // 23:30 UTC on Sunday 13 December is already Monday 00:30 in Paris.
  const at = new Date("2026-12-13T23:30:00Z");
  expect(wallOf(at, "Europe/Paris")).toMatchObject({
    month: 11,
    day: 14,
    hour: 0,
    weekday: 0,
  });
  expect(wallOf(at, "UTC")).toMatchObject({ day: 13, hour: 23, weekday: 6 });
});

test("a day starts at local midnight, summer time and month ends included", () => {
  expect(dayStart({ year: 2026, month: 11, day: 14 }, "Europe/Paris")).toEqual(
    new Date("2026-12-13T23:00:00Z"),
  );
  expect(dayStart({ year: 2026, month: 6, day: 1 }, "Europe/Paris")).toEqual(
    new Date("2026-06-30T22:00:00Z"),
  );
  expect(
    dayStart({ year: 2026, month: 2, day: 9 }, "America/New_York"),
  ).toEqual(new Date("2026-03-09T04:00:00Z"));
  expect(addDays({ year: 2026, month: 11, day: 31 }, 1)).toEqual({
    year: 2027,
    month: 0,
    day: 1,
  });
});
