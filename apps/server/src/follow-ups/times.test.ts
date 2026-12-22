import { expect, test } from "vitest";
import { addDays, localTime } from "./times.ts";

test("addDays crosses month and year boundaries and rejects impossible dates", () => {
  expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  expect(() => addDays("2026-02-31", 0)).toThrow(RangeError);
  expect(() => addDays("2026-04-31", 1)).toThrow(RangeError);
});

test("localTime handles winter and summer time in Europe/Paris", () => {
  expect(localTime("2026-01-15", 9, "Europe/Paris").toISOString()).toBe(
    "2026-01-15T08:00:00.000Z",
  );
  expect(localTime("2026-07-15", 9, "Europe/Paris").toISOString()).toBe(
    "2026-07-15T07:00:00.000Z",
  );
});
