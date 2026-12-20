import type { EventInput, EventRepeat } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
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

/** When it next starts from `now` on; undefined once a single one is past. */
function nextStart(
  row: EventRow,
  cron: string | null,
  timezone: string,
  now: Date,
): Date | undefined {
  if (row.startsAt > now) return row.startsAt;
  return cron ? nextCronTime(cron, timezone, now) : undefined;
}

/** Puts the event's next start on the schedule, in place of the former one. */
function reschedule(db: Database, row: EventRow, now: Date): void {
  removeSchedules(db, { kind: "event", refId: row.id });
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
}

function valuesOf(db: Database, author: Author, input: EventInput) {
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
    startsAt: new Date(input.start),
    endsAt: new Date(input.end),
    repeat: input.repeat,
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
  const next = { ...row, ...valuesOf(db, author, input) };
  db.update(plannedEvent).set(next).where(eq(plannedEvent.id, row.id)).run();
  reschedule(db, next, now);
}

export function deleteEvent(db: Database, id: string): void {
  removeSchedules(db, { kind: "event", refId: id });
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
