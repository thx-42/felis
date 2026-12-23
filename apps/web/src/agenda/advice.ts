import type { AgendaItem } from "@felis/shared";
import { isSameDay } from "./look.ts";
import { isAutomation } from "./range.ts";

/** How close a next event is before the advice names it. */
const soonMs = 2 * 60 * 60_000;

export type DayAdvice =
  | { kind: "freeDay" }
  | { kind: "freeUntil"; at: Date }
  | { kind: "next"; at: Date; title: string };

/**
 * A short advice for the day, from its real events only: nothing planned, a
 * free stretch before the next one, or the next one coming soon.
 */
export function dayAdvice(items: readonly AgendaItem[], now: Date): DayAdvice {
  const upcoming = items
    .filter(
      (item) => !isAutomation(item) && isSameDay(new Date(item.start), now),
    )
    .filter((item) => new Date(item.start).getTime() > now.getTime())
    .sort((left, right) => left.start.localeCompare(right.start));
  const first = upcoming[0];
  if (!first) return { kind: "freeDay" };
  const at = new Date(first.start);
  if (at.getTime() - now.getTime() >= soonMs) {
    return { kind: "freeUntil", at };
  }
  return { kind: "next", at, title: first.title };
}
