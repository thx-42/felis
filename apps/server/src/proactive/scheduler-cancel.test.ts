import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { schedule, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { setHeartbeatSchedule } from "./recurring-schedules.ts";
import { addWakeup, createScheduler, removeSchedules } from "./scheduler.ts";

const logger = pino({ level: "silent" });
let cleanup: () => Promise<void> = async () => undefined;
afterEach(() => cleanup());

test("never fires an entry cancelled or switched off since it was read", async () => {
  const testDb = await createTestDatabase();
  cleanup = testDb.cleanup;
  const workspaceId = newId();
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
  const wakeup = (agentMemberId: string, at: string) =>
    addWakeup(testDb.db, {
      workspaceId,
      agentMemberId,
      at: new Date(at),
      timezone: "Europe/Paris",
      payload: {},
      now: new Date("2026-12-05T06:00:00Z"),
    });
  const first = wakeup("agent-1", "2026-12-05T07:00:00Z");
  wakeup("agent-2", "2026-12-05T07:00:01Z");
  setHeartbeatSchedule(testDb.db, {
    workspaceId,
    agentMemberId: "agent-3",
    heartbeat: { everyMinutes: 30 },
    timezone: "Europe/Paris",
    now: new Date("2026-12-05T06:00:00Z"),
  });
  const seen: string[] = [];
  const scheduler = createScheduler({
    db: testDb.db,
    logger,
    now: () => new Date("2026-12-05T07:05:00Z"),
    onDue: async (due) => {
      seen.push(due.id);
      removeSchedules(testDb.db, { kind: "wakeup", refId: "agent-2" });
    },
    onMissed: () => {},
    // The heartbeat was taken out of the agent's file.
    heartbeatOf: () => null,
  });

  await scheduler.tick();

  expect(seen.filter((id) => id !== first)).toEqual([]);
  expect(seen).toEqual([first]);
  expect(testDb.db.select().from(schedule).all()).toHaveLength(0);
});
