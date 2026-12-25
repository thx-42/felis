import {
  type EventInput,
  type EventRepeat,
  eventReminderOffsets,
} from "@felis/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, member, plannedEvent, schedule } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { AppError } from "../errors.ts";
import { nextCronTime } from "./schedule-times.ts";
import { removeSchedules } from "./scheduler.ts";

type EventRow = typeof plannedEvent.$inferSelect;
export type Author = { workspaceId: string; memberId: string };

/** The five-field cron of a repeating event, read from its first start. */
export function cronOf(
  repeat: EventRepeat,
  start: Date,
  timezone: string,
): string | null {
  if (repeat === "none") return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    hour: "numeric",
    minute: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(start);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  const clock = `${Number(part("minute"))} ${Number(part("hour"))}`;
  if (repeat === "daily") return `${clock} * * *`;
  if (repeat === "weekdays") return `${clock} * * 1-5`;
  if (repeat === "weekly") return `${clock} * * ${part("weekday")}`;
  return `${clock} ${part("day")} * *`;
}

/** The first start still ahead of `now`, repeat or single. */
function nextStart(
  row: EventRow,
  cron: string | null,
  timezone: string,
  now: Date,
): Date | undefined {
  if (row.startsAt > now) return row.startsAt;
  return cron ? nextCronTime(cron, timezone, now) : undefined;
}

/**
 * The first occurrence whose reminder still lies ahead of `now`. Repeating
 * events use the workspace clock through their cron; a single one is fixed.
 */
function nextReminderStart(
  row: EventRow,
  cron: string | null,
  timezone: string,
  now: Date,
  offset: number,
): Date | undefined {
  if (cron === null) {
    return row.startsAt.getTime() - offset > now.getTime()
      ? row.startsAt
      : undefined;
  }
  const threshold = new Date(now.getTime() + offset);
  if (row.startsAt > threshold) return row.startsAt;
  return nextCronTime(cron, timezone, threshold);
}

/** Puts the event's next reminder on the same schedule as its start. */
function scheduleReminder(
  db: Database,
  row: EventRow,
  cron: string | null,
  timezone: string,
  now: Date,
): void {
  const offset = eventReminderOffsets[row.reminder ?? "none"];
  if (offset <= 0) return;
  const start = nextReminderStart(row, cron, timezone, now, offset);
  if (!start) return;
  db.insert(schedule)
    .values({
      id: newId(),
      workspaceId: row.workspaceId,
      kind: "event_reminder",
      refId: row.id,
      cron,
      timezone,
      payload: { offsetMs: String(offset) },
      nextAt: new Date(start.getTime() - offset),
      createdAt: now,
    })
    .run();
}

function clearSchedules(db: Database, eventId: string): void {
  removeSchedules(db, { kind: "event", refId: eventId });
  removeSchedules(db, { kind: "event_reminder", refId: eventId });
}

/** Puts the event's next start and reminder on the schedule, in place of the former ones. */
function reschedule(db: Database, row: EventRow, now: Date): void {
  clearSchedules(db, row.id);
  const timezone = workspaceTimezone(db, row.workspaceId);
  const cron = cronOf(row.repeat, row.startsAt, timezone);
  const nextAt = nextStart(row, cron, timezone, now);
  if (!nextAt) return;
  db.insert(schedule)
    .values({
      id: newId(),
      workspaceId: row.workspaceId,
      kind: "event",
      refId: row.id,
      cron,
      timezone,
      nextAt,
      createdAt: now,
    })
    .run();
  scheduleReminder(db, row, cron, timezone, now);
}

/**
 * Invited members of the workspace, kept once each and in order. One who was
 * invited `before` and has left since goes, and never blocks the others.
 */
function participantsOf(
  db: Database,
  workspaceId: string,
  ids: readonly string[] | undefined,
  before: readonly string[],
): string[] {
  const wanted = [...new Set(ids ?? [])];
  if (wanted.length === 0) return [];
  const found = db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), inArray(member.id, wanted)))
    .all();
  const here = new Set(found.map(({ id }) => id));
  if (wanted.some((id) => !here.has(id) && !before.includes(id))) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  }
  return wanted.filter((id) => here.has(id));
}

function valuesOf(
  db: Database,
  author: Author,
  input: EventInput,
  before: readonly string[] = [],
) {
  const { workspaceId } = author;
  const found = db
    .select({ owner: agent.ownerUserId })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(member.id, input.agentMemberId),
        eq(member.workspaceId, workspaceId),
        isNull(agent.retiredAt),
      ),
    )
    .get();
  const writer = db
    .select({ userId: member.userId })
    .from(member)
    .where(eq(member.id, author.memberId))
    .get();
  // A personal agent is asked by its own human only.
  if (!found || (found.owner && found.owner !== writer?.userId)) {
    throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  }
  return {
    title: input.title,
    description: input.description,
    location: input.location?.trim() || null,
    participants: participantsOf(db, workspaceId, input.participants, before),
    startsAt: new Date(input.start),
    endsAt: new Date(input.end),
    repeat: input.repeat,
    colorHue: input.color ?? null,
    reminder: input.reminder ?? "none",
    agentMemberId: input.agentMemberId,
  };
}

/** A single event already over would never reach its agent. */
function assertAhead(input: EventInput, now: Date): void {
  if (input.repeat === "none" && Date.parse(input.start) <= now.getTime()) {
    throw new AppError("INVALID_REQUEST", "api:errors.eventInThePast");
  }
}

export function createEvent(
  db: Database,
  author: Author,
  input: EventInput,
  now = new Date(),
): string {
  assertAhead(input, now);
  const row = {
    ...valuesOf(db, author, input),
    id: newId(),
    workspaceId: author.workspaceId,
    createdByMemberId: author.memberId,
    createdAt: now,
  };
  db.insert(plannedEvent).values(row).run();
  reschedule(db, row, now);
  return row.id;
}

export function updateEvent(
  db: Database,
  row: EventRow,
  input: EventInput,
  now = new Date(),
): void {
  // Rewording a past event is fine; moving one into the past is not.
  if (Date.parse(input.start) !== row.startsAt.getTime()) {
    assertAhead(input, now);
  }
  const author = {
    workspaceId: row.workspaceId,
    memberId: row.createdByMemberId,
  };
  const next = {
    ...row,
    ...valuesOf(db, author, input, row.participants ?? []),
  };
  db.update(plannedEvent).set(next).where(eq(plannedEvent.id, row.id)).run();
  reschedule(db, next, now);
}

export function deleteEvent(db: Database, id: string): void {
  clearSchedules(db, id);
  db.delete(plannedEvent).where(eq(plannedEvent.id, id)).run();
}

export function findEvent(db: Database, id: string): EventRow | undefined {
  return db.select().from(plannedEvent).where(eq(plannedEvent.id, id)).get();
}

export function eventsOf(db: Database, workspaceId: string): EventRow[] {
  return db
    .select()
    .from(plannedEvent)
    .where(eq(plannedEvent.workspaceId, workspaceId))
    .orderBy(asc(plannedEvent.startsAt))
    .all();
}
