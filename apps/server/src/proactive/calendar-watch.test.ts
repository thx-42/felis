import { workflowGraphSchema } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import {
  calendarEntry,
  calendarFire,
  member,
  message,
  sensor,
  thread,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { jsonModel } from "../runs/testing.ts";
import type { CalendarEvent, CalendarRange } from "./caldav.ts";
import { saveSensor } from "./sensor-store.ts";
import { createSensorWatch } from "./sensor-watch.ts";
import { workspaceWithMoka } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function caldavConfig() {
  return {
    kind: "caldav" as const,
    url: "https://caldav.example.test/dav/",
    user: "teo@example.test",
    password: "s3cret",
    everyMinutes: 15 as const,
  };
}

function graphFor(sensorId: string, minutesBefore = 30) {
  return workflowGraphSchema.parse({
    nodes: [
      {
        id: "calendar",
        type: "calendar",
        config: { sensor: sensorId, minutesBefore },
      },
      { id: "read", type: "quarantine", config: { agent: "moka" } },
      {
        id: "tell",
        type: "message",
        config: {
          agent: "moka",
          destination: { kind: "dm", human: "teo" },
          text: "{{ read.title }} : {{ read.summary }}",
        },
      },
    ],
    edges: [
      { from: "calendar", to: "read" },
      { from: "read", to: "tell" },
    ],
  });
}

async function setUp() {
  const { model, calls } = jsonModel({
    title: "Rendez-vous",
    summary: "Chez le dentiste",
    answer: null,
    fields: {},
  });
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws, humanId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), eq(member.role, "agent")))
      .get()?.id ?? "";
  const saved = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    { name: "Agenda", config: caldavConfig() },
  );
  const workflow = server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    {
      name: "Agenda",
      description: "",
      graph: graphFor(saved.sensor.id),
      active: true,
    },
  );
  return { ws, humanId, saved, mokaId, calls, workflowId: workflow.id };
}

function sentTo(mokaId: string): string[] {
  return server.db
    .select({ body: message.bodyMd })
    .from(message)
    .innerJoin(thread, eq(thread.id, message.threadId))
    .where(
      and(eq(message.authorMemberId, mokaId), isNull(thread.workflowRunId)),
    )
    .all()
    .map((row) => row.body);
}

test("a CalDAV sensor fires once per event when its lead time comes", async () => {
  const { saved, mokaId, calls } = await setUp();
  const clock = new Date("2026-12-05T10:00:00Z");
  const soon = new Date(clock.getTime() + 20 * 60_000);
  const later = new Date(clock.getTime() + 3 * 3_600_000);
  const events: CalendarEvent[] = [
    {
      uid: "soon",
      title: "Dentiste",
      start: soon,
      end: new Date(soon.getTime() + 3_600_000),
      description: "Contrôle",
    },
    {
      uid: "later",
      title: "Déjeuner",
      start: later,
      end: new Date(later.getTime() + 3_600_000),
      description: "",
    },
  ];
  let requested: CalendarRange | undefined;
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    listCalendar: async (_connection, range) => {
      requested = range;
      return events;
    },
  });

  await watch.tick();
  expect(requested?.to.getTime() ?? 0).toBe(clock.getTime() + 14 * 86_400_000);
  await expect
    .poll(() => sentTo(mokaId))
    .toEqual(["Rendez-vous : Chez le dentiste"]);
  expect(JSON.stringify(calls[0]?.prompt)).toContain("Dentiste");
  expect(
    server.db
      .select()
      .from(calendarEntry)
      .where(eq(calendarEntry.sensorId, saved.sensor.id))
      .all()
      .map((row) => row.uid)
      .sort(),
  ).toEqual(["later", "soon"]);
  expect(server.db.select().from(calendarFire).all()).toHaveLength(1);
  expect(
    server.db.select().from(sensor).where(eq(sensor.id, saved.sensor.id)).get(),
  ).toMatchObject({ checkedAt: clock, error: null });

  await watch.tick();
  expect(sentTo(mokaId)).toHaveLength(1);
  expect(server.db.select().from(calendarFire).all()).toHaveLength(1);
});

test("deleting a workflow clears what it already fired", async () => {
  const { ws, mokaId, workflowId } = await setUp();
  const clock = new Date("2026-12-05T10:00:00Z");
  const soon = new Date(clock.getTime() + 20 * 60_000);
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    listCalendar: async () => [
      {
        uid: "soon",
        title: "Dentiste",
        start: soon,
        end: new Date(soon.getTime() + 3_600_000),
        description: "",
      },
    ],
  });
  await watch.tick();
  await expect.poll(() => sentTo(mokaId)).toHaveLength(1);
  expect(server.db.select().from(calendarFire).all()).toHaveLength(1);
  server.workflows.remove(ws, workflowId);
  expect(server.db.select().from(calendarFire).all()).toEqual([]);
});

test("a failed calendar read lands in the sensor error without stopping the tick", async () => {
  const { saved } = await setUp();
  const clock = new Date("2026-12-05T10:00:00Z");
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    listCalendar: async () => {
      throw new AppError(
        "CALDAV_UNREACHABLE",
        "common:errors.caldavUnreachable",
        { params: { url: "https://caldav.example.test/dav/" } },
      );
    },
  });

  await watch.tick();
  expect(
    server.db.select().from(sensor).where(eq(sensor.id, saved.sensor.id)).get(),
  ).toMatchObject({ checkedAt: clock, error: "CALDAV_UNREACHABLE" });
});

test("an event removed from the calendar sends none of its later reminders", async () => {
  const { ws, humanId, saved, mokaId } = await setUp();
  server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    {
      name: "Juste avant",
      description: "",
      graph: graphFor(saved.sensor.id, 5),
      active: true,
    },
  );
  let clock = new Date("2026-12-05T10:00:00Z");
  const start = new Date(clock.getTime() + 20 * 60_000);
  let events: CalendarEvent[] = [
    {
      uid: "soon",
      title: "Dentiste",
      start,
      end: new Date(start.getTime() + 3_600_000),
      description: "",
    },
  ];
  const watch = createSensorWatch({
    db: server.db,
    vault: server.vault,
    workflows: server.workflows,
    logger: pino({ level: "silent" }),
    now: () => clock,
    listCalendar: async () => events,
  });

  await watch.tick();
  await expect.poll(() => sentTo(mokaId)).toHaveLength(1);
  // Cancelled before the five-minute reminder, seen at the next read.
  events = [];
  clock = new Date(clock.getTime() + 16 * 60_000);
  await watch.tick();
  expect(server.db.select().from(calendarEntry).all()).toEqual([]);
  expect(server.db.select().from(calendarFire).all()).toEqual([]);
  expect(sentTo(mokaId)).toHaveLength(1);
});
