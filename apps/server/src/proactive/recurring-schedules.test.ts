import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { schedule, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import {
  retimeRecurring,
  setHeartbeatSchedule,
} from "./recurring-schedules.ts";
import { addWakeup, setCronSchedule } from "./scheduler.ts";

let cleanup: () => Promise<void> = async () => undefined;
afterEach(() => cleanup());

async function setUp() {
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
  const nextOf = (kind: "heartbeat" | "workflow" | "wakeup") =>
    testDb.db.select().from(schedule).where(eq(schedule.kind, kind)).get()
      ?.nextAt;
  return { db: testDb.db, workspaceId, nextOf };
}

test("a restart keeps a visit's due time; a new rhythm moves it", async () => {
  const { db, workspaceId, nextOf } = await setUp();
  const visit = (everyMinutes: number, now: string) =>
    setHeartbeatSchedule(db, {
      workspaceId,
      agentMemberId: "agent-1",
      heartbeat: { everyMinutes },
      timezone: "Europe/Paris",
      now: new Date(now),
    });
  visit(30, "2026-12-05T10:00:00Z");
  visit(30, "2026-12-05T10:29:00Z");
  expect(nextOf("heartbeat")).toEqual(new Date("2026-12-05T10:30:00Z"));
  visit(60, "2026-12-05T10:29:00Z");
  expect(nextOf("heartbeat")).toEqual(new Date("2026-12-05T11:29:00Z"));
});

test("a new workspace time zone keeps the local hour of timed workflows only", async () => {
  const { db, workspaceId, nextOf } = await setUp();
  const now = new Date("2026-12-05T06:00:00Z");
  setCronSchedule(db, {
    workspaceId,
    kind: "workflow",
    refId: "workflow-1",
    nodeId: "every-morning",
    cron: "0 9 * * *",
    timezone: "Europe/Paris",
    now,
  });
  expect(nextOf("workflow")).toEqual(new Date("2026-12-05T08:00:00Z"));
  const at = new Date("2026-12-07T08:00:00Z");
  addWakeup(db, {
    workspaceId,
    agentMemberId: "agent-1",
    at,
    timezone: "Europe/Paris",
    payload: {},
    now,
  });

  retimeRecurring(db, workspaceId, "UTC", now);
  expect(nextOf("workflow")).toEqual(new Date("2026-12-05T09:00:00Z"));
  expect(nextOf("wakeup")).toEqual(at);
});
