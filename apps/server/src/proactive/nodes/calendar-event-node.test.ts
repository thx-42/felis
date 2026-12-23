import { calendarEventNodeSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../../api/testing.ts";
import type { CaldavConnection, NewCalendarEvent } from "../caldav.ts";
import { saveSensor } from "../sensor-store.ts";
import { workspaceWithMoka } from "../testing.ts";
import { fillTemplate } from "../workflow-graph.ts";
import type { NodeRun } from "../workflow-run.ts";
import { runCalendarEventNode } from "./calendar-event-node.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

type EventNode = ReturnType<typeof calendarEventNodeSchema.parse>;

function runFor(node: EventNode, start: string): NodeRun<EventNode> {
  const values = new Map([["briefing", { title: "Déjeuner", start }]]);
  return {
    node,
    workspaceId: "",
    workflowRunId: "run",
    fill: (text: string) => fillTemplate(text, values),
    values,
    parents: ["briefing"],
    signal: new AbortController().signal,
  };
}

async function setUp() {
  server = await createSignedInApp();
  const { ws } = await workspaceWithMoka(server);
  const saved = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    {
      name: "Agenda",
      config: {
        kind: "caldav",
        url: "https://caldav.example.test/dav/",
        user: "teo@example.test",
        password: "s3cret",
        everyMinutes: 15,
      },
    },
  );
  const node = calendarEventNodeSchema.parse({
    id: "event",
    type: "calendar_event",
    config: {
      sensor: saved.sensor.id,
      title: "{{ briefing.title }}",
      start: "{{ briefing.start }}",
      durationMinutes: 45,
    },
  });
  return { ws, node };
}

test("the calendar_event node writes the filled title and date", async () => {
  const { ws, node } = await setUp();
  let received:
    | { connection: CaldavConnection; event: NewCalendarEvent }
    | undefined;
  const run = { ...runFor(node, "2026-12-06T12:00:00.000Z"), workspaceId: ws };

  const result = await runCalendarEventNode(
    {
      db: server.db,
      vault: server.vault,
      addEvent: async (connection, event) => {
        received = { connection, event };
        return { uid: "uid-1" };
      },
    },
    run,
  );

  expect(received?.event.title).toBe("Déjeuner");
  expect(received?.event.start.toISOString()).toBe("2026-12-06T12:00:00.000Z");
  expect(received?.event.durationMinutes).toBe(45);
  expect(result).toEqual({ status: "done", output: { uid: "uid-1" } });
});

test("an hour without a zone is read on the workspace's clock", async () => {
  const { ws, node } = await setUp();
  const starts: string[] = [];
  const deps = {
    db: server.db,
    vault: server.vault,
    addEvent: async (_: CaldavConnection, event: NewCalendarEvent) => {
      starts.push(event.start.toISOString());
      return { uid: "uid" };
    },
  };
  for (const start of ["2026-12-06T09:00", "2026-07-06 09:00:00"]) {
    await runCalendarEventNode(deps, {
      ...runFor(node, start),
      workspaceId: ws,
    });
  }
  // Paris, in winter then in summer.
  expect(starts).toEqual([
    "2026-12-06T08:00:00.000Z",
    "2026-07-06T07:00:00.000Z",
  ]);
});

test("an invalid filled date is a clear error", async () => {
  const { ws, node } = await setUp();
  const run = { ...runFor(node, "pas une date"), workspaceId: ws };

  await expect(
    runCalendarEventNode(
      {
        db: server.db,
        vault: server.vault,
        addEvent: async () => ({ uid: "" }),
      },
      run,
    ),
  ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
});
