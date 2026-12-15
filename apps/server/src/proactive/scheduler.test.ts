import pino from "pino";
import { afterEach, beforeEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { schedule, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { AppError } from "../errors.ts";
import { setHeartbeatSchedule } from "./recurring-schedules.ts";
import { nextCronTime, nextHeartbeatTime } from "./schedule-times.ts";
import {
  addWakeup,
  createScheduler,
  type DueSchedule,
  setCronSchedule,
} from "./scheduler.ts";

const logger = pino({ level: "silent" });

let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let workspaceId: string;

beforeEach(async () => {
  testDb = await createTestDatabase();
  workspaceId = newId();
  testDb.db
    .insert(workspace)
    .values({
      id: workspaceId,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: new Date(),
    })
    .run();
});

afterEach(async () => {
  await testDb.cleanup();
});

function entries(): (typeof schedule.$inferSelect)[] {
  return testDb.db.select().from(schedule).all();
}

function capture(run: () => void): unknown {
  try {
    run();
    return null;
  } catch (error) {
    return error;
  }
}

test("reads a cron in its timezone, strictly after the reference", () => {
  const next = nextCronTime(
    "0 8 * * *",
    "Europe/Paris",
    new Date("2026-12-05T06:00:00Z"),
  );
  expect(next.toISOString()).toBe("2026-12-05T07:00:00.000Z");
});

test("rejects an invalid cron with INVALID_CRON", () => {
  const error = capture(() => {
    nextCronTime("not a cron", "Europe/Paris", new Date());
  });
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe("INVALID_CRON");
});

test("adds the heartbeat interval inside its window", () => {
  const next = nextHeartbeatTime(
    { everyMinutes: 30, from: "08:00", to: "22:00" },
    "Europe/Paris",
    new Date("2026-12-05T10:00:00Z"),
  );
  expect(next.toISOString()).toBe("2026-12-05T10:30:00.000Z");
});

test("moves a heartbeat outside its window to the next opening", () => {
  const next = nextHeartbeatTime(
    { everyMinutes: 30, from: "08:00", to: "22:00" },
    "Europe/Paris",
    new Date("2026-12-05T20:50:00Z"),
  );
  expect(next.toISOString()).toBe("2026-12-06T07:00:00.000Z");
});

test("handles a window that spans midnight", () => {
  const heartbeat = { everyMinutes: 30, from: "22:00", to: "02:00" };
  expect(
    nextHeartbeatTime(
      heartbeat,
      "Europe/Paris",
      new Date("2026-12-05T20:45:00Z"),
    ).toISOString(),
  ).toBe("2026-12-05T21:15:00.000Z");
  expect(
    nextHeartbeatTime(
      heartbeat,
      "Europe/Paris",
      new Date("2026-12-06T00:50:00Z"),
    ).toISOString(),
  ).toBe("2026-12-06T21:00:00.000Z");
});

test("keeps every heartbeat time when there is no window", () => {
  const next = nextHeartbeatTime(
    { everyMinutes: 30 },
    "Europe/Paris",
    new Date("2026-12-05T10:00:00Z"),
  );
  expect(next.toISOString()).toBe("2026-12-05T10:30:00.000Z");
});

test("passes a due cron entry to onDue and advances it", async () => {
  setCronSchedule(testDb.db, {
    workspaceId,
    kind: "workflow",
    refId: "workflow-1",
    nodeId: "node-1",
    cron: "0 8 * * *",
    timezone: "Europe/Paris",
    now: new Date("2026-12-05T06:00:00Z"),
  });
  const seen: DueSchedule[] = [];
  const scheduler = createScheduler({
    db: testDb.db,
    logger,
    now: () => new Date("2026-12-05T07:05:00Z"),
    onDue: async (due) => {
      seen.push(due);
    },
    onMissed: () => {},
    heartbeatOf: () => null,
  });

  await scheduler.tick();

  expect(seen).toHaveLength(1);
  expect(seen[0]?.scheduledAt.toISOString()).toBe("2026-12-05T07:00:00.000Z");
  const [row] = entries();
  expect(row?.nextAt.toISOString()).toBe("2026-12-06T07:00:00.000Z");
  expect(row?.lastAt?.toISOString()).toBe("2026-12-05T07:00:00.000Z");
});

test("passes a due wakeup to onDue and removes it", async () => {
  const id = addWakeup(testDb.db, {
    workspaceId,
    agentMemberId: "agent-1",
    at: new Date("2026-12-05T07:00:00Z"),
    timezone: "Europe/Paris",
    payload: { thread: "thread-1", reason: "check the mail" },
    now: new Date("2026-12-05T06:00:00Z"),
  });
  const seen: DueSchedule[] = [];
  const scheduler = createScheduler({
    db: testDb.db,
    logger,
    now: () => new Date("2026-12-05T07:00:00Z"),
    onDue: async (due) => {
      seen.push(due);
    },
    onMissed: () => {},
    heartbeatOf: () => null,
  });

  await scheduler.tick();

  expect(seen).toHaveLength(1);
  expect(seen[0]?.id).toBe(id);
  expect(seen[0]?.payload).toEqual({
    thread: "thread-1",
    reason: "check the mail",
  });
  expect(entries()).toHaveLength(0);
});

test("reports an entry more than an hour late as missed", async () => {
  setCronSchedule(testDb.db, {
    workspaceId,
    kind: "workflow",
    refId: "workflow-1",
    nodeId: "node-1",
    cron: "0 8 * * *",
    timezone: "Europe/Paris",
    now: new Date("2026-12-05T06:00:00Z"),
  });
  const missed: DueSchedule[] = [];
  const seen: DueSchedule[] = [];
  const scheduler = createScheduler({
    db: testDb.db,
    logger,
    now: () => new Date("2026-12-05T09:00:00Z"),
    onDue: async (due) => {
      seen.push(due);
    },
    onMissed: (due) => {
      missed.push(due);
    },
    heartbeatOf: () => null,
  });

  await scheduler.tick();

  expect(missed).toHaveLength(1);
  expect(seen).toHaveLength(0);
});

test("keeps handling the next entry when onDue throws", async () => {
  const failing = addWakeup(testDb.db, {
    workspaceId,
    agentMemberId: "agent-1",
    at: new Date("2026-12-05T07:00:00Z"),
    timezone: "Europe/Paris",
    payload: { thread: "thread-1" },
    now: new Date("2026-12-05T06:00:00Z"),
  });
  const surviving = addWakeup(testDb.db, {
    workspaceId,
    agentMemberId: "agent-2",
    at: new Date("2026-12-05T07:00:00Z"),
    timezone: "Europe/Paris",
    payload: { thread: "thread-2" },
    now: new Date("2026-12-05T06:00:00Z"),
  });
  const seen: string[] = [];
  const scheduler = createScheduler({
    db: testDb.db,
    logger,
    now: () => new Date("2026-12-05T07:00:00Z"),
    onDue: async (due) => {
      if (due.id === failing) throw new Error("boom");
      seen.push(due.id);
    },
    onMissed: () => {},
    heartbeatOf: () => null,
  });

  await scheduler.tick();

  expect(seen).toEqual([surviving]);
  expect(entries()).toHaveLength(0);
});

test("removes a heartbeat entry whose heartbeat is gone", async () => {
  setHeartbeatSchedule(testDb.db, {
    workspaceId,
    agentMemberId: "agent-1",
    heartbeat: { everyMinutes: 30 },
    timezone: "Europe/Paris",
    now: new Date("2026-12-05T06:00:00Z"),
  });
  const scheduler = createScheduler({
    db: testDb.db,
    logger,
    now: () => new Date("2026-12-05T06:35:00Z"),
    onDue: async () => {},
    onMissed: () => {},
    heartbeatOf: () => null,
  });

  await scheduler.tick();

  expect(entries()).toHaveLength(0);
});

test("keeps a single entry when a cron schedule is set twice", () => {
  const input = {
    workspaceId,
    kind: "workflow" as const,
    refId: "workflow-1",
    nodeId: "node-1",
    timezone: "Europe/Paris",
    now: new Date("2026-12-05T06:00:00Z"),
  };
  setCronSchedule(testDb.db, { ...input, cron: "0 8 * * *" });
  setCronSchedule(testDb.db, { ...input, cron: "30 8 * * *" });

  const rows = entries();
  expect(rows).toHaveLength(1);
  expect(rows[0]?.cron).toBe("30 8 * * *");
  expect(rows[0]?.nextAt.toISOString()).toBe("2026-12-05T07:30:00.000Z");
});
