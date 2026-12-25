// The agenda gathers what is planned and what ran, in time order.
import { agendaSchema, workflowGraphSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { agent, calendarEntry, member, user } from "../db/schema.ts";
import { addWakeup } from "../proactive/scheduler.ts";
import { saveSensor } from "../proactive/sensor-store.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const graph = workflowGraphSchema.parse({
  nodes: [
    { id: "hourly", type: "schedule", config: { cron: "0 * * * *" } },
    { id: "now", type: "manual", config: {} },
    {
      id: "tell",
      type: "message",
      config: {
        agent: "moka",
        destination: { kind: "dm", human: "teo" },
        text: "Rapport.",
      },
    },
  ],
  edges: [
    { from: "hourly", to: "tell" },
    { from: "now", to: "tell" },
  ],
});

/** An event the last CalDAV check would have left. */
function seedCalendar(ws: string, now: Date) {
  const calendar = saveSensor(
    server.db,
    server.vault,
    { workspaceId: ws },
    {
      name: "Agenda",
      config: {
        kind: "caldav",
        url: "https://dav.example.test",
        user: "teo",
        password: "p",
        everyMinutes: 15,
      },
    },
  );
  server.db
    .insert(calendarEntry)
    .values({
      id: newId(),
      workspaceId: ws,
      sensorId: calendar.sensor.id,
      uid: "bkk",
      title: "Vol pour Bangkok",
      startsAt: new Date(now.getTime() + 90 * 60_000),
      endsAt: new Date(now.getTime() + 150 * 60_000),
      description: "",
    })
    .run();
}

const seatOf = (agentId: string) =>
  server.db.select().from(member).where(eq(member.agentId, agentId)).get()
    ?.id ?? "";

test("routines, a heartbeat, a reminder and a run, between two instants", async () => {
  server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const saved = server.workflows.save(
    { workspaceId: ws, memberId: humanId },
    { name: "Rapport", description: "", graph, active: true },
  );
  await server.browser.get(`/api/agents/${agentId}/hierarchy`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      directLine: null,
      heartbeat: { everyMinutes: 60 },
    }),
  });
  const now = new Date();
  addWakeup(server.db, {
    workspaceId: ws,
    agentMemberId: seatOf(agentId),
    at: new Date(now.getTime() + 30 * 60_000),
    timezone: "Europe/Paris",
    payload: { threadId: "t", note: "boire de l'eau", by: humanId },
    now,
  });
  await server.workflows.launch({
    workspaceId: ws,
    workflowId: saved.id,
    nodeId: "now",
    output: { by: "teo" },
  });
  seedCalendar(ws, now);
  const from = new Date(now.getTime() - 60_000).toISOString();
  const to = new Date(now.getTime() + 3 * 3_600_000 + 60_000).toISOString();
  const response = await server.browser.get(
    `/api/workspaces/${ws}/agenda?from=${from}&to=${to}`,
  );
  const { items } = agendaSchema.parse(await response.json());
  const count = (kind: string) =>
    items.filter((entry) => entry.kind === kind).length;
  // One routine per full hour after the schedule was set, whatever the time.
  const hours =
    Math.floor(Date.parse(to) / 3_600_000) -
    Math.floor(now.getTime() / 3_600_000);
  expect(count("routine")).toBe(hours);
  const beats = items
    .filter((entry) => entry.kind === "heartbeat")
    .map((entry) => Date.parse(entry.start));
  expect(beats.length).toBeGreaterThanOrEqual(2);
  expect(beats[1] ?? 0).toBe((beats[0] ?? 0) + 3_600_000);
  expect(items.find((entry) => entry.kind === "event")?.title).toBe(
    "Vol pour Bangkok",
  );
  expect(items.find((entry) => entry.kind === "reminder")?.title).toBe(
    "boire de l'eau",
  );
  expect(items.find((entry) => entry.kind === "run")).toMatchObject({
    title: "Rapport",
    status: "done",
  });
  expect(items.map((entry) => entry.start)).toEqual(
    [...items.map((entry) => entry.start)].sort(),
  );
  const wrong = await server.browser.get(
    `/api/workspaces/${ws}/agenda?from=${to}&to=${from}`,
  );
  expect(wrong.status).toBe(400);
});

test("a personal agent's reminder is for its owner alone", async () => {
  server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const now = new Date();
  addWakeup(server.db, {
    workspaceId: ws,
    agentMemberId: seatOf(agentId),
    at: new Date(now.getTime() + 60_000),
    timezone: "Europe/Paris",
    payload: { threadId: "t", note: "offrir un cadeau", by: humanId },
    now,
  });
  const from = now.toISOString();
  const to = new Date(now.getTime() + 3_600_000).toISOString();
  const lea = await server.signInSecondAccount();
  const other = server.db
    .select()
    .from(user)
    .where(eq(user.handle, "lea"))
    .get();
  server.db
    .insert(member)
    .values({
      id: "lea-seat",
      workspaceId: ws,
      userId: other?.id,
      role: "owner",
    })
    .run();
  const reminders = async () => {
    const seen = await lea.get(
      `/api/workspaces/${ws}/agenda?from=${from}&to=${to}`,
    );
    return agendaSchema
      .parse(await seen.json())
      .items.filter((entry) => entry.kind === "reminder").length;
  };
  expect(await reminders()).toBe(1);
  const owner = server.db
    .select()
    .from(member)
    .where(eq(member.id, humanId))
    .get()?.userId;
  server.db
    .update(agent)
    .set({ ownerUserId: owner })
    .where(eq(agent.id, agentId))
    .run();
  expect(await reminders()).toBe(0);
});
