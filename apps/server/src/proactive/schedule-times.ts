import type { AgentHeartbeat } from "@felis/shared";
import { Cron } from "croner";
import { AppError } from "../errors.ts";

const minutesPerHour = 60;
const msPerMinute = 60_000;

/** "08:30" as minutes since midnight. */
function clockMinutes(clock: string): number {
  const [hours = "0", minutes = "0"] = clock.split(":");
  return Number(hours) * minutesPerHour + Number(minutes);
}

/** The wall-clock minutes since midnight of an instant, read in `timezone`. */
function minutesOfDay(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "0";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "0";
  return Number(hour) * minutesPerHour + Number(minute);
}

/** Whether a wall-clock minute falls in `[from, to)`, midnight-spanning when needed. */
function insideWindow(minutes: number, from: number, to: number): boolean {
  return from <= to
    ? minutes >= from && minutes < to
    : minutes >= from || minutes < to;
}

/** Whether an instant falls between two clock times of `timezone`. */
export function insideHours(
  date: Date,
  timezone: string,
  hours: { from: string; to: string },
): boolean {
  return insideWindow(
    minutesOfDay(date, timezone),
    clockMinutes(hours.from),
    clockMinutes(hours.to),
  );
}

/** The next instant at `clock` (HH:MM) strictly after `after`. */
export function nextClockTime(
  clock: string,
  timezone: string,
  after: Date,
): Date {
  const minutes = clockMinutes(clock);
  const hour = Math.floor(minutes / minutesPerHour);
  const minute = minutes % minutesPerHour;
  const job = new Cron(`${minute} ${hour} * * *`, {
    timezone,
    mode: "5-part",
    paused: true,
  });
  const next = job.nextRun(after);
  if (next === null) {
    throw new Error(`The ${clock} clock time has no next occurrence`);
  }
  return next;
}

/** Next occurrence strictly after `after`, read in `timezone`. */
export function nextCronTime(
  cron: string,
  timezone: string,
  after: Date,
): Date {
  try {
    const job = new Cron(cron, {
      timezone,
      mode: "5-part",
      paused: true,
    });
    const next = job.nextRun(after);
    if (next === null) {
      throw new Error("The cron expression has no next occurrence");
    }
    return next;
  } catch (error) {
    throw new AppError("INVALID_CRON", "common:errors.invalidCron", {
      cause: error,
    });
  }
}

/** `after + everyMinutes`, moved to the next window opening when outside it. */
export function nextHeartbeatTime(
  heartbeat: AgentHeartbeat,
  timezone: string,
  after: Date,
): Date {
  const candidate = new Date(
    after.getTime() + heartbeat.everyMinutes * msPerMinute,
  );
  if (heartbeat.from === undefined || heartbeat.to === undefined) {
    return candidate;
  }
  const from = clockMinutes(heartbeat.from);
  const to = clockMinutes(heartbeat.to);
  if (insideWindow(minutesOfDay(candidate, timezone), from, to)) {
    return candidate;
  }
  return nextClockTime(heartbeat.from, timezone, after);
}
