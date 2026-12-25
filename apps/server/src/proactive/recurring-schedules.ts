import { type AgentHeartbeat, agentHeartbeatSchema } from "@felis/shared";
import { and, eq, isNotNull, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { schedule } from "../db/schema.ts";
import { nextCronTime, nextHeartbeatTime } from "./schedule-times.ts";

/** What the heartbeat entry was computed from, kept to tell a real change. */
function rhythmOf(heartbeat: AgentHeartbeat): string {
  return JSON.stringify(heartbeat);
}

/**
 * Puts the agent's heartbeat on the schedule. An entry from the same rhythm
 * and time zone keeps its due time: a restart must not push a visit back.
 */
export function setHeartbeatSchedule(
  db: Database,
  input: {
    workspaceId: string;
    agentMemberId: string;
    heartbeat: AgentHeartbeat;
    timezone: string;
    now: Date;
  },
): void {
  const rhythm = rhythmOf(input.heartbeat);
  const nextAt = nextHeartbeatTime(input.heartbeat, input.timezone, input.now);
  const current = and(
    eq(schedule.kind, "heartbeat"),
    eq(schedule.refId, input.agentMemberId),
  );
  db.transaction((tx) => {
    const found = tx.select().from(schedule).where(current).get();
    if (
      found?.timezone === input.timezone &&
      found.payload?.rhythm === rhythm
    ) {
      return;
    }
    tx.delete(schedule).where(current).run();
    tx.insert(schedule)
      .values({
        id: newId(),
        workspaceId: input.workspaceId,
        kind: "heartbeat",
        refId: input.agentMemberId,
        timezone: input.timezone,
        payload: { rhythm },
        nextAt,
        createdAt: input.now,
      })
      .run();
  });
}

/** The next reminder time in a new zone: the event's clock, shifted back. */
function reminderAfterOffset(
  cron: string,
  timezone: string,
  now: Date,
  payload: Record<string, string> | null,
): Date {
  const offset = Number(payload?.offsetMs);
  if (!Number.isFinite(offset) || offset <= 0) {
    return nextCronTime(cron, timezone, now);
  }
  const start = nextCronTime(cron, timezone, new Date(now.getTime() + offset));
  return new Date(start.getTime() - offset);
}

function storedRhythm(payload: Record<string, string> | null) {
  if (!payload?.rhythm) return null;
  try {
    const parsed = agentHeartbeatSchema.safeParse(JSON.parse(payload.rhythm));
    return parsed.success ? parsed.data : null;
  } catch {
    // An unreadable rhythm is recomputed at the agent's next save or restart.
    return null;
  }
}

/**
 * Moves the workspace's recurring entries (timed workflows, visits) to its
 * new time zone, so they keep their local hour. One-time reminders were
 * set for an instant and stay where they are. Call it in the transaction
 * that changes the zone.
 */
export function retimeRecurring(
  db: Database,
  workspaceId: string,
  timezone: string,
  now: Date,
): void {
  const rows = db
    .select()
    .from(schedule)
    .where(
      and(
        eq(schedule.workspaceId, workspaceId),
        or(isNotNull(schedule.cron), eq(schedule.kind, "heartbeat")),
      ),
    )
    .all();
  for (const row of rows) {
    const rhythm = storedRhythm(row.payload);
    const nextAt =
      row.cron === null
        ? rhythm
          ? nextHeartbeatTime(rhythm, timezone, row.lastAt ?? now)
          : row.nextAt
        : row.kind === "event_reminder"
          ? reminderAfterOffset(row.cron, timezone, now, row.payload)
          : nextCronTime(row.cron, timezone, now);
    db.update(schedule)
      .set({ timezone, nextAt })
      .where(eq(schedule.id, row.id))
      .run();
  }
}
