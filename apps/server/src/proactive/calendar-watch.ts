import type { CaldavSensorConfig } from "@felis/shared";
import { and, eq, gt, gte, isNull, lt, lte } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { calendarEntry, calendarFire, sensor } from "../db/schema.ts";
import type { createVault } from "../vault/vault.ts";
import {
  type CalendarEvent,
  calendarWindow,
  connectionOf,
  type listEvents,
  maxCalendarEvents,
} from "./caldav.ts";
import {
  errorCode,
  recordSensorFailure,
  sensorTimeoutMs,
  withTimeout,
} from "./sensor-check.ts";
import {
  type CalendarListener,
  calendarListeners,
} from "./sensor-listeners.ts";
import type { SensorRow } from "./sensor-store.ts";
import type { WorkflowService } from "./workflows.ts";

type Vault = ReturnType<typeof createVault>;

export type CalendarWatchDeps = {
  db: Database;
  vault: Vault;
  workflows: Pick<WorkflowService, "begin">;
  logger: Pick<Logger, "error" | "warn">;
  /** The calendar reader; tests replace it. */
  listCalendar: typeof listEvents;
  /** Per-check deadline in milliseconds. */
  timeoutMs?: number;
};

export type CalendarRow = SensorRow & { config: CaldavSensorConfig };

type EntryRow = typeof calendarEntry.$inferSelect;

const everyMs = 60_000;
const windowMs = 15 * everyMs;

export function isCaldav(row: SensorRow): row is CalendarRow {
  return row.config.kind === "caldav";
}

/**
 * The stored entries of the range just read follow the calendar: an event
 * gone is removed, fired or not, so its later reminders do not go out; one
 * still there keeps its row, and with it the reminders already sent.
 */
function replaceEntries(
  deps: CalendarWatchDeps,
  row: CalendarRow,
  events: CalendarEvent[],
  range: { from: Date; to: Date },
): void {
  const kept = new Set(events.map((event) => keyOf(event.uid, event.start)));
  const stored = deps.db
    .select({
      id: calendarEntry.id,
      uid: calendarEntry.uid,
      startsAt: calendarEntry.startsAt,
    })
    .from(calendarEntry)
    .where(
      and(
        eq(calendarEntry.sensorId, row.id),
        gte(calendarEntry.startsAt, range.from),
        lt(calendarEntry.startsAt, range.to),
      ),
    )
    .all();
  for (const entry of stored) {
    if (kept.has(keyOf(entry.uid, entry.startsAt))) continue;
    deps.db.delete(calendarEntry).where(eq(calendarEntry.id, entry.id)).run();
  }
  for (const event of events) {
    deps.db
      .insert(calendarEntry)
      .values({
        id: newId(),
        workspaceId: row.workspaceId,
        sensorId: row.id,
        uid: event.uid,
        title: event.title,
        startsAt: event.start,
        endsAt: event.end,
        description: event.description,
      })
      .onConflictDoUpdate({
        target: [
          calendarEntry.sensorId,
          calendarEntry.uid,
          calendarEntry.startsAt,
        ],
        set: {
          title: event.title,
          endsAt: event.end,
          description: event.description,
        },
      })
      .run();
  }
}

function keyOf(uid: string, start: Date): string {
  return `${uid}\u0000${start.getTime()}`;
}

/** Reads the next two weeks and stores them; failures land in `sensor.error`. */
export async function checkCalendarSensor(
  deps: CalendarWatchDeps,
  row: CalendarRow,
  now: Date,
): Promise<void> {
  try {
    const resolve = (ref: string) => deps.vault.resolve(row.workspaceId, ref);
    const range = calendarWindow(now);
    const events = await withTimeout(
      deps.listCalendar(connectionOf(row.config, resolve), range),
      deps.timeoutMs ?? sensorTimeoutMs,
    );
    deps.db.transaction(() =>
      replaceEntries(deps, row, events.slice(0, maxCalendarEvents), range),
    );
    deps.db
      .update(sensor)
      .set({ checkedAt: now, error: null })
      .where(eq(sensor.id, row.id))
      .run();
  } catch (error) {
    recordSensorFailure(deps, row, now, error, "calendar check failed");
  }
}

function isWithinWindow(
  entry: EntryRow,
  listener: CalendarListener,
  now: Date,
): boolean {
  const due = entry.startsAt.getTime() - listener.minutesBefore * everyMs;
  const elapsed = now.getTime() - due;
  return elapsed >= 0 && elapsed < windowMs;
}

function alreadyFired(
  deps: CalendarWatchDeps,
  entry: EntryRow,
  listener: CalendarListener,
): boolean {
  const found = deps.db
    .select({ entryId: calendarFire.entryId })
    .from(calendarFire)
    .where(
      and(
        eq(calendarFire.entryId, entry.id),
        eq(calendarFire.workflowId, listener.workflowId),
        eq(calendarFire.nodeId, listener.nodeId),
      ),
    )
    .get();
  return found !== undefined;
}

function markFired(
  deps: CalendarWatchDeps,
  entry: EntryRow,
  listener: CalendarListener,
  now: Date,
): void {
  deps.db
    .insert(calendarFire)
    .values({
      entryId: entry.id,
      workflowId: listener.workflowId,
      nodeId: listener.nodeId,
    })
    .onConflictDoNothing()
    .run();
  deps.db
    .update(calendarEntry)
    .set({ firedAt: now })
    .where(and(eq(calendarEntry.id, entry.id), isNull(calendarEntry.firedAt)))
    .run();
}

function outputOf(entry: EntryRow): Record<string, string> {
  return {
    title: entry.title,
    start: entry.startsAt.toISOString(),
    end: entry.endsAt.toISOString(),
    description: entry.description,
  };
}

/**
 * Marks the reminder and records its run in one transaction: a restart
 * resumes that run and never fires the reminder a second time.
 */
function launchFor(
  deps: CalendarWatchDeps,
  row: CalendarRow,
  entry: EntryRow,
  listener: CalendarListener,
  now: Date,
): void {
  const start = deps.db.transaction(() => {
    const begun = deps.workflows.begin({
      workspaceId: row.workspaceId,
      workflowId: listener.workflowId,
      nodeId: listener.nodeId,
      output: outputOf(entry),
    });
    markFired(deps, entry, listener, now);
    return begun;
  });
  start();
}

/** The entries a trigger can still fire for: within the longest lead time. */
function entriesInReach(
  deps: CalendarWatchDeps,
  row: CalendarRow,
  listeners: CalendarListener[],
  now: Date,
): EntryRow[] {
  const lead = Math.max(...listeners.map((listener) => listener.minutesBefore));
  return deps.db
    .select()
    .from(calendarEntry)
    .where(
      and(
        eq(calendarEntry.sensorId, row.id),
        gt(calendarEntry.startsAt, new Date(now.getTime() - windowMs)),
        lte(calendarEntry.startsAt, new Date(now.getTime() + lead * everyMs)),
      ),
    )
    .all();
}

/** Launches every trigger whose lead time just came, once per node. */
export function fireDueEvents(
  deps: CalendarWatchDeps,
  row: CalendarRow,
  now: Date,
): void {
  const listeners = calendarListeners(deps.db, row.workspaceId, row.id);
  if (listeners.length === 0) return;
  for (const entry of entriesInReach(deps, row, listeners, now)) {
    for (const listener of listeners) {
      if (!isWithinWindow(entry, listener, now)) continue;
      if (alreadyFired(deps, entry, listener)) continue;
      try {
        launchFor(deps, row, entry, listener, now);
      } catch (error) {
        deps.logger.error(
          {
            code: errorCode(error),
            sensorId: row.id,
            workflowId: listener.workflowId,
          },
          "workflow launch failed",
        );
      }
    }
  }
}
