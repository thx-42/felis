import type { AgendaItem } from "@felis/shared";

/** More repeats than this of one entry in a day are shown as one series (D-134). */
const perDay = 4;

/** Only what repeats on its own is folded; a written or a calendar event stays whole. */
const foldable: ReadonlySet<AgendaItem["kind"]> = new Set([
  "routine",
  "heartbeat",
  "run",
]);

/** The first repeat of each hour of the clock, and how many the hour holds. */
function byHour(
  list: readonly AgendaItem[],
  hourOf: Intl.DateTimeFormat,
): NonNullable<AgendaItem["hours"]> {
  const hours = new Map<string, { start: string; count: number }>();
  for (const { start } of list) {
    const key = hourOf.format(new Date(start));
    const hour = hours.get(key);
    if (hour) hour.count += 1;
    else hours.set(key, { start, count: 1 });
  }
  return [...hours.values()];
}

/**
 * Folds the repeats of one entry within a day of the workspace's time zone
 * into a single item: from the first start to the last, with their count.
 * The items come in time order and leave in time order.
 */
export function foldSeries(
  items: readonly AgendaItem[],
  timezone: string,
): AgendaItem[] {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: timezone });
  const hourOf = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hour: "2-digit",
    timeZoneName: "shortOffset",
  });
  const groups = new Map<string, AgendaItem[]>();
  for (const entry of items) {
    if (!foldable.has(entry.kind)) {
      groups.set(`${groups.size}`, [entry]);
      continue;
    }
    const key = JSON.stringify([
      entry.kind,
      entry.ref,
      entry.title,
      entry.status,
      day.format(new Date(entry.start)),
    ]);
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups.values()]
    .flatMap((list) => {
      const first = list[0];
      const last = list.at(-1);
      if (list.length <= perDay || !first || !last) return list;
      return [
        {
          ...first,
          end: last.end ?? last.start,
          count: list.length,
          hours: byHour(list, hourOf),
        },
      ];
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}
