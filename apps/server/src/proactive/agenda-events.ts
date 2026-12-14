import type { Database } from "../db/database.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { cronOf, eventsOf } from "./planned-events.ts";
import { nextCronTime } from "./schedule-times.ts";

type Range = { from: Date; to: Date };

/** At most this many occurrences of one repeating event. */
const perEvent = 60;

/** The starts of the events written here that fall in the range. */
export function writtenEvents(db: Database, workspaceId: string, range: Range) {
  const timezone = workspaceTimezone(db, workspaceId);
  return eventsOf(db, workspaceId).flatMap((row) => {
    const length = row.endsAt.getTime() - row.startsAt.getTime();
    const cron = cronOf(row.repeat, row.startsAt, timezone);
    let at =
      cron === null || row.startsAt >= range.from
        ? row.startsAt
        : nextCronTime(cron, timezone, new Date(range.from.getTime() - 1));
    const found: { id: string; title: string; start: Date; end: Date }[] = [];
    while (at >= range.from && at <= range.to && found.length < perEvent) {
      const end = new Date(at.getTime() + length);
      found.push({ id: row.id, title: row.title, start: at, end });
      if (cron === null) break;
      at = nextCronTime(cron, timezone, at);
    }
    return found;
  });
}
