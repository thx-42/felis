import { expect, test } from "vitest";
import { mayTakeInitiative, visitsOf } from "./quiet-hours.ts";

const at = (clock: string) => new Date(`2026-12-23T${clock}:00Z`);

test("quiet nights keep visits to the day, unless hours were written", () => {
  const heartbeat = { everyMinutes: 60 };
  expect(visitsOf({ heartbeat })).toEqual(heartbeat);
  expect(visitsOf({ heartbeat, quietNights: true })).toEqual({
    everyMinutes: 60,
    from: "07:00",
    to: "21:00",
  });
  const written = { everyMinutes: 60, from: "20:00", to: "23:00" };
  expect(visitsOf({ heartbeat: written, quietNights: true })).toEqual(written);
});

test("initiative waits for its hours, in the time of the space", () => {
  const nights = { quietNights: true as const };
  expect(mayTakeInitiative(nights, "UTC", at("21:00"))).toBe(false);
  expect(mayTakeInitiative(nights, "UTC", at("07:00"))).toBe(true);
  expect(mayTakeInitiative(nights, "Asia/Tokyo", at("12:30"))).toBe(false);
  const morning = { initiativeWhen: "morning" as const };
  expect(mayTakeInitiative(morning, "Europe/Paris", at("08:00"))).toBe(true);
  expect(mayTakeInitiative(morning, "Europe/Paris", at("14:00"))).toBe(false);
  expect(mayTakeInitiative({}, "UTC", at("03:00"))).toBe(true);
});
