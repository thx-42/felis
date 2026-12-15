import { expandRecurringEvent, type VEvent } from "node-ical";
import type { CalendarRange } from "./caldav.ts";

/** A recurring event cannot expand into more than this many occurrences per read. */
export const maxOccurrencesPerEvent = 200;
const expandIterations = 1000;
const maxExpandSteps = 24;

export type Occurrence = { start: Date; end: Date };

function expandUntil(event: VEvent, from: Date, to: Date): Occurrence[] {
  return expandRecurringEvent(event, {
    from,
    to,
    maxIterations: expandIterations,
  }).map((instance) => ({ start: instance.start, end: instance.end }));
}

function isIterationLimit(error: unknown): boolean {
  return error instanceof Error && error.message.includes("Maximum iterations");
}

/** Truncated window expansion when a dense rule exceeds the iteration cap. */
function boundedExpansion(event: VEvent, range: CalendarRange): Occurrence[] {
  let low = range.from.getTime();
  let high = range.to.getTime();
  let best: Occurrence[] = [];
  for (let step = 0; step < maxExpandSteps && high - low > 1000; step += 1) {
    const mid = Math.floor((low + high) / 2);
    try {
      const found = expandUntil(event, range.from, new Date(mid));
      if (found.length >= maxOccurrencesPerEvent) {
        return found.slice(0, maxOccurrencesPerEvent);
      }
      best = found;
      low = mid;
    } catch (error) {
      if (!isIterationLimit(error)) throw error;
      high = mid;
    }
  }
  return best.slice(0, maxOccurrencesPerEvent);
}

export function occurrencesOf(
  event: VEvent,
  range: CalendarRange,
): Occurrence[] {
  if (event.rrule) {
    // The server may send the rule instead of every instance: expand it here.
    try {
      return expandUntil(event, range.from, range.to).slice(
        0,
        maxOccurrencesPerEvent,
      );
    } catch (error) {
      if (!isIterationLimit(error)) throw error;
      return boundedExpansion(event, range);
    }
  }
  const start = event.start;
  const end = event.end ?? start;
  if (
    start.getTime() > range.to.getTime() ||
    end.getTime() < range.from.getTime()
  ) {
    return [];
  }
  return [{ start, end }];
}
