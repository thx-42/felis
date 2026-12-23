import type { AgendaItem, AgentHeartbeat } from "@felis/shared";
import { and, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { ownerOfMember } from "../agents/personal-guard.ts";
import { readsThread, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  calendarEntry,
  member,
  schedule,
  workflow,
  workflowRun,
} from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { writtenEvents } from "./agenda-events.ts";
import { foldSeries } from "./agenda-series.ts";
import { nextCronTime, nextHeartbeatTime } from "./schedule-times.ts";

type Range = { from: Date; to: Date };

/**
 * At most this many occurrences of one repeating entry: a heartbeat every
 * five minutes over the six weeks a month shows; they are folded per day after.
 */
const perEntry = 13_000;

function occurrences(
  next: (after: Date) => Date,
  first: Date,
  range: Range,
): Date[] {
  const found: Date[] = [];
  // A range further on starts from itself, not from every repeat until then.
  let at =
    first < range.from ? next(new Date(range.from.getTime() - 1)) : first;
  while (at <= range.to && found.length < perEntry) {
    if (at >= range.from) found.push(at);
    at = next(at);
  }
  return found;
}

const item = (
  kind: AgendaItem["kind"],
  title: string,
  start: Date,
  ref: string | null,
  rest: Partial<Pick<AgendaItem, "end" | "status" | "color" | "location">> = {},
): AgendaItem => ({
  kind,
  title,
  start: start.toISOString(),
  end: rest.end ?? null,
  ref,
  status: rest.status ?? null,
  count: 1,
  ...(rest.color !== undefined && { color: rest.color }),
  ...(rest.location ? { location: rest.location } : {}),
});

function workflowNames(db: Database, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  return new Map(
    db
      .select({ id: workflow.id, name: workflow.name })
      .from(workflow)
      .where(inArray(workflow.id, ids))
      .all()
      .map((row) => [row.id, row.name]),
  );
}

/** Of the working agents: a deleted one keeps no appointment (D-240). */
function agentHandles(db: Database, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  return new Map(
    db
      .select({ id: member.id, handle: agent.handle })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(and(inArray(member.id, ids), isNull(agent.retiredAt)))
      .all()
      .map((row) => [row.id, `@${row.handle}`]),
  );
}

type Viewer = { memberId: string; userId: string };

/**
 * A reminder's note comes from a conversation: only its readers see it, and a
 * personal agent's are its owner's.
 */
function seesReminder(
  db: Database,
  viewer: Viewer,
  row: typeof schedule.$inferSelect,
): boolean {
  const owner = ownerOfMember(db, row.refId);
  if (owner !== null) return owner === viewer.userId;
  const from = row.payload?.threadId;
  const place = from === undefined ? undefined : threadPlace(db, from);
  return !place || readsThread(db, place, viewer.memberId);
}

/** What is planned: routines and visits repeated over the range, reminders once. */
function planned(
  db: Database,
  workspaceId: string,
  range: Range,
  heartbeatOf: (memberId: string) => AgentHeartbeat | undefined,
  viewer: Viewer,
): AgendaItem[] {
  const rows = db
    .select()
    .from(schedule)
    .where(
      and(eq(schedule.workspaceId, workspaceId), ne(schedule.kind, "event")),
    )
    .all();
  const names = workflowNames(
    db,
    rows.filter((row) => row.kind === "workflow").map((row) => row.refId),
  );
  const handles = agentHandles(
    db,
    rows.filter((row) => row.kind !== "workflow").map((row) => row.refId),
  );
  return rows.flatMap((row) => {
    if (row.kind === "wakeup") {
      const inside =
        handles.has(row.refId) &&
        row.nextAt >= range.from &&
        row.nextAt <= range.to &&
        seesReminder(db, viewer, row);
      return inside
        ? [
            item(
              "reminder",
              row.payload?.note ?? "",
              row.nextAt,
              row.payload?.threadId ?? null,
            ),
          ]
        : [];
    }
    if (row.kind === "workflow" && row.cron) {
      const cron = row.cron;
      return occurrences(
        (after) => nextCronTime(cron, row.timezone, after),
        row.nextAt,
        range,
      ).map((at) => item("routine", names.get(row.refId) ?? "", at, row.refId));
    }
    const beat = heartbeatOf(row.refId);
    if (row.kind !== "heartbeat" || !beat) return [];
    return occurrences(
      (after) => nextHeartbeatTime(beat, row.timezone, after),
      row.nextAt,
      range,
    ).map((at) =>
      item("heartbeat", handles.get(row.refId) ?? "", at, row.refId),
    );
  });
}

/** What ran: each workflow execution started in the range, with its outcome. */
function ran(db: Database, workspaceId: string, range: Range): AgendaItem[] {
  return db
    .select({ run: workflowRun, name: workflow.name })
    .from(workflowRun)
    .innerJoin(workflow, eq(workflow.id, workflowRun.workflowId))
    .where(
      and(
        eq(workflow.workspaceId, workspaceId),
        gte(workflowRun.startedAt, range.from),
        lte(workflowRun.startedAt, range.to),
      ),
    )
    .limit(perEntry)
    .all()
    .map(({ run, name }) =>
      item("run", name, run.startedAt, run.workflowId, {
        end: run.endedAt?.toISOString() ?? null,
        status: run.status,
      }),
    );
}

/** Your calendar's events, as the last CalDAV check left them. */
function events(db: Database, workspaceId: string, range: Range): AgendaItem[] {
  return db
    .select()
    .from(calendarEntry)
    .where(
      and(
        eq(calendarEntry.workspaceId, workspaceId),
        lte(calendarEntry.startsAt, range.to),
        gte(calendarEntry.endsAt, range.from),
      ),
    )
    .limit(500)
    .all()
    .map((entry) =>
      item("event", entry.title, entry.startsAt, entry.sensorId, {
        end: entry.endsAt.toISOString(),
      }),
    );
}

/** The events written here, repeated from their first start. */
function written(db: Database, workspaceId: string, range: Range) {
  return writtenEvents(db, workspaceId, range).map((event) =>
    item("planned", event.title, event.start, event.id, {
      end: event.end.toISOString(),
      color: event.color,
      location: event.location,
    }),
  );
}

/** The workspace's agenda between two instants, in time order; dense repeats folded per day. */
export function agendaItems(
  db: Database,
  workspaceId: string,
  range: Range,
  heartbeatOf: (memberId: string) => AgentHeartbeat | undefined,
  viewer: Viewer,
): AgendaItem[] {
  const all = [
    ...events(db, workspaceId, range),
    ...planned(db, workspaceId, range, heartbeatOf, viewer),
    ...written(db, workspaceId, range),
    ...ran(db, workspaceId, range),
  ].sort((a, b) => a.start.localeCompare(b.start));
  return foldSeries(all, workspaceTimezone(db, workspaceId));
}
