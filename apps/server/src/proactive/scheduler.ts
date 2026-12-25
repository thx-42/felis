import type { AgentHeartbeat } from "@felis/shared";
import { and, asc, eq, lte } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { schedule } from "../db/schema.ts";
import { nextCronTime, nextHeartbeatTime } from "./schedule-times.ts";

const defaultEveryMs = 15_000;
const missedAfterMs = 3_600_000;

export type DueSchedule = {
  id: string;
  workspaceId: string;
  kind:
    | "workflow"
    | "heartbeat"
    | "wakeup"
    | "event"
    | "event_reminder"
    | "card";
  refId: string;
  nodeId: string | null;
  payload: Record<string, string> | null;
  scheduledAt: Date;
};

export type SchedulerDeps = {
  db: Database;
  logger: Pick<Logger, "warn" | "error">;
  now?: () => Date;
  onDue: (due: DueSchedule) => Promise<void>;
  /** A task due while the server was down; logged when not given. */
  onMissed?: (due: DueSchedule) => void;
  heartbeatOf: (
    workspaceId: string,
    agentMemberId: string,
  ) => { heartbeat: AgentHeartbeat; timezone: string } | null;
  everyMs?: number;
  /** Nothing starts while an update waits for the agents (D-237). */
  held?: () => boolean;
};

type ScheduleRow = typeof schedule.$inferSelect;

type NextState =
  | { type: "keep"; nextAt: Date }
  | { type: "remove" }
  /** Switched off: removed without firing. */
  | { type: "cancel" };

function toDue(row: ScheduleRow): DueSchedule {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    kind: row.kind,
    refId: row.refId,
    nodeId: row.nodeId,
    payload: row.payload,
    scheduledAt: row.nextAt,
  };
}

/** Replaces the workflow trigger's entry, if any. */
export function setCronSchedule(
  db: Database,
  input: {
    workspaceId: string;
    kind: "workflow";
    refId: string;
    nodeId: string;
    cron: string;
    timezone: string;
    now: Date;
  },
): void {
  const nextAt = nextCronTime(input.cron, input.timezone, input.now);
  db.transaction((tx) => {
    tx.delete(schedule)
      .where(
        and(
          eq(schedule.kind, "workflow"),
          eq(schedule.refId, input.refId),
          eq(schedule.nodeId, input.nodeId),
        ),
      )
      .run();
    tx.insert(schedule)
      .values({
        id: newId(),
        workspaceId: input.workspaceId,
        kind: "workflow",
        refId: input.refId,
        nodeId: input.nodeId,
        cron: input.cron,
        timezone: input.timezone,
        nextAt,
        createdAt: input.now,
      })
      .run();
  });
}

/** Adds a one-time reminder and returns its id. */
export function addWakeup(
  db: Database,
  input: {
    workspaceId: string;
    agentMemberId: string;
    at: Date;
    timezone: string;
    payload: Record<string, string>;
    now: Date;
  },
): string {
  const id = newId();
  db.insert(schedule)
    .values({
      id,
      workspaceId: input.workspaceId,
      kind: "wakeup",
      refId: input.agentMemberId,
      timezone: input.timezone,
      payload: input.payload,
      nextAt: input.at,
      createdAt: input.now,
    })
    .run();
  return id;
}

/** Removes every entry of a kind for one workflow or agent. */
export function removeSchedules(
  db: Database,
  filter: {
    kind:
      | "workflow"
      | "heartbeat"
      | "wakeup"
      | "event"
      | "event_reminder"
      | "card";
    refId: string;
  },
): void {
  db.delete(schedule)
    .where(
      and(eq(schedule.kind, filter.kind), eq(schedule.refId, filter.refId)),
    )
    .run();
}

/** How long before its event this reminder row rings, from its payload. */
function reminderOffsetOf(row: ScheduleRow): number | undefined {
  const offset = Number(row.payload?.offsetMs);
  return Number.isFinite(offset) && offset > 0 ? offset : undefined;
}

/** What becomes of an entry once it has been handled. */
function advance(deps: SchedulerDeps, row: ScheduleRow, now: Date): NextState {
  if (row.cron !== null) {
    if (row.kind === "event_reminder") {
      const offset = reminderOffsetOf(row);
      if (offset === undefined) return { type: "remove" };
      // The next occurrence whose reminder is still ahead of now.
      const start = nextCronTime(
        row.cron,
        row.timezone,
        new Date(now.getTime() + offset),
      );
      return { type: "keep", nextAt: new Date(start.getTime() - offset) };
    }
    return {
      type: "keep",
      nextAt: nextCronTime(row.cron, row.timezone, now),
    };
  }
  if (row.kind === "heartbeat") {
    const found = deps.heartbeatOf(row.workspaceId, row.refId);
    if (found === null) return { type: "cancel" };
    return {
      type: "keep",
      nextAt: nextHeartbeatTime(found.heartbeat, found.timezone, now),
    };
  }
  return { type: "remove" };
}

/**
 * Stores the next state before any callback, so a failure never loops. False
 * if the entry was removed or moved since it was read: it must not fire.
 */
function storeAdvance(
  db: Database,
  row: ScheduleRow,
  state: NextState,
): boolean {
  const unchanged = and(
    eq(schedule.id, row.id),
    eq(schedule.nextAt, row.nextAt),
  );
  const { changes } =
    state.type === "keep"
      ? db
          .update(schedule)
          .set({ nextAt: state.nextAt, lastAt: row.nextAt })
          .where(unchanged)
          .run()
      : db.delete(schedule).where(unchanged).run();
  return changes > 0 && state.type !== "cancel";
}

async function runTick(deps: SchedulerDeps): Promise<void> {
  const now = deps.now ? deps.now() : new Date();
  const rows = deps.db
    .select()
    .from(schedule)
    .where(lte(schedule.nextAt, now))
    .orderBy(asc(schedule.nextAt))
    .all();
  for (const row of rows) {
    if (!storeAdvance(deps.db, row, advance(deps, row, now))) continue;
    const due = toDue(row);
    if (now.getTime() - row.nextAt.getTime() > missedAfterMs) {
      if (deps.onMissed) deps.onMissed(due);
      else {
        deps.logger.warn(
          { scheduleId: due.id, kind: due.kind },
          "Scheduled task missed while the server was down: not replayed",
        );
      }
      continue;
    }
    try {
      await deps.onDue(due);
    } catch (err) {
      deps.logger.error({ err, scheduleId: row.id }, "scheduled task failed");
    }
  }
}

export function createScheduler(deps: SchedulerDeps): {
  tick(): Promise<void>;
  start(): void;
  stop(): void;
} {
  let running = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const tick = async (): Promise<void> => {
    if (running || deps.held?.()) return;
    running = true;
    try {
      await runTick(deps);
    } finally {
      running = false;
    }
  };

  const start = (): void => {
    if (timer !== undefined) return;
    timer = setInterval(() => {
      void tick().catch((err: unknown) => {
        deps.logger.warn({ err }, "scheduler tick failed");
      });
    }, deps.everyMs ?? defaultEveryMs);
    timer.unref();
  };

  const stop = (): void => {
    if (timer === undefined) return;
    clearInterval(timer);
    timer = undefined;
  };

  return { tick, start, stop };
}
