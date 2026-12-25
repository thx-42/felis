import type { AgendaItem } from "@felis/shared";

export type View = "month" | "week" | "day";

export const views: readonly View[] = ["month", "week", "day"];

/** Minutes an event without an end, or a very short one, is drawn with. */
const minimumMinutes = 30;
const dayMinutes = 1440;

export function addDays(date: Date, count: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + count);
}

/** Monday 00:00 (local time) of the week holding `at`. */
export function mondayOf(at: Date): Date {
  const start = addDays(at, 0);
  return addDays(start, -((start.getDay() + 6) % 7));
}

/** The days a view shows, and the span to ask the server for. */
export function rangeOf(view: View, cursor: Date) {
  const first = addDays(cursor, 0);
  let start = first;
  let count = 1;
  if (view === "week") {
    start = mondayOf(first);
    count = 7;
  } else if (view === "month") {
    const monthStart = new Date(first.getFullYear(), first.getMonth(), 1);
    const monthEnd = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    start = mondayOf(monthStart);
    count = Math.round(
      (addDays(mondayOf(monthEnd), 7).getTime() - start.getTime()) / 86_400_000,
    );
  }
  const days = Array.from({ length: count }, (_, index) =>
    addDays(start, index),
  );
  return { days, start, end: addDays(start, count) };
}

/** The cursor one page further (or back, with a negative step). */
export function shiftCursor(view: View, cursor: Date, step: number): Date {
  if (view === "month") {
    return new Date(cursor.getFullYear(), cursor.getMonth() + step, 1);
  }
  return addDays(cursor, view === "week" ? step * 7 : step);
}

/** What runs by itself: routines, heartbeats and runs, folded per day (D-134). */
const automationKinds: ReadonlySet<AgendaItem["kind"]> = new Set([
  "routine",
  "heartbeat",
  "run",
]);

export function isAutomation(item: AgendaItem): boolean {
  return automationKinds.has(item.kind);
}

/** The real events on one side, the automations kept aside on the other. */
export function splitAutomations(items: readonly AgendaItem[]) {
  return {
    shown: items.filter((item) => !isAutomation(item)),
    automations: items.filter(isAutomation),
  };
}

/** On the time grid, a folded series is drawn at the hours it happens, not across the day. */
export function unfoldHours(items: readonly AgendaItem[]): AgendaItem[] {
  return items
    .flatMap(({ hours, ...item }) =>
      hours === undefined
        ? [item]
        : hours.map((hour) => ({ ...item, ...hour, end: null })),
    )
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** How many times the automations ran, folded series counted whole. */
export function countAutomations(items: readonly AgendaItem[]): number {
  return items.reduce(
    (total, item) => total + (isAutomation(item) ? item.count : 0),
    0,
  );
}

/**
 * The instants an item covers on one day, clipped to that day. A point (no
 * end, or an empty span) keeps its start, so an item spanning several days
 * shows up, shortened, on each day it crosses.
 */
function spanOn(item: AgendaItem, day: Date) {
  const start = new Date(item.start).getTime();
  const dayStart = day.getTime();
  const dayEnd = addDays(day, 1).getTime();
  const end = item.end === null ? start : new Date(item.end).getTime();
  if (end <= start) return { from: start, to: start, point: true };
  return {
    from: Math.max(start, dayStart),
    to: Math.min(end, dayEnd),
    point: false,
  };
}

/** Each day's items, in time order; an item running past midnight appears on each day. */
export function itemsByDay(
  days: readonly Date[],
  items: readonly AgendaItem[],
) {
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start));
  return days.map((day) => {
    const dayStart = day.getTime();
    const dayEnd = addDays(day, 1).getTime();
    return {
      day,
      items: sorted.filter((item) => {
        const span = spanOn(item, day);
        return span.point
          ? span.from >= dayStart && span.from < dayEnd
          : span.from < dayEnd && span.to > span.from;
      }),
    };
  });
}

export type Placed = {
  item: AgendaItem;
  /** Minutes since midnight. */
  top: number;
  height: number;
  /** Column among the items that overlap this one, and how many columns. */
  lane: number;
  lanes: number;
};

/** Minutes on the clock, not elapsed: a day may last 23 or 25 hours. */
function minuteOf(at: number, day: Date): number {
  if (at <= day.getTime()) return 0;
  if (at >= addDays(day, 1).getTime()) return dayMinutes;
  const date = new Date(at);
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/** Where each item of a day sits on the hour grid; overlapping ones share the width. */
export function layoutDay(day: Date, items: readonly AgendaItem[]): Placed[] {
  const placed: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const lanes = Math.max(0, ...cluster.map((entry) => entry.lane)) + 1;
    for (const entry of cluster) entry.lanes = lanes;
    placed.push(...cluster);
    cluster = [];
  };
  for (const item of items) {
    const { from, to, point } = spanOn(item, day);
    const start = minuteOf(from, day);
    const top = Math.min(dayMinutes - minimumMinutes, start);
    const length = point ? 0 : minuteOf(to, day) - start;
    const height = Math.min(dayMinutes - top, Math.max(minimumMinutes, length));
    if (cluster.length > 0 && top >= clusterEnd) flush();
    let lane = 0;
    while (cluster.some((e) => e.lane === lane && e.top + e.height > top))
      lane += 1;
    cluster.push({ item, top, height, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, top + height);
  }
  flush();
  return placed;
}
