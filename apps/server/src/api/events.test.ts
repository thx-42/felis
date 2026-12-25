// A human writes events in the agenda; their agent is asked when one starts.
import {
  agendaSchema,
  type EventInput,
  plannedEventsSchema,
} from "@felis/shared";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { member, message, schedule } from "../db/schema.ts";
import { createWakes } from "../proactive/agent-wakes.ts";
import { cronOf } from "../proactive/planned-events.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { addMember, send } from "./gateway-testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setUp() {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const moka =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const start = new Date(Date.now() + 86_400_000);
  start.setUTCSeconds(0, 0);
  const input: EventInput = {
    title: "Revue",
    description: "Fais la revue de la semaine.",
    start: start.toISOString(),
    end: new Date(start.getTime() + 1_800_000).toISOString(),
    repeat: "weekly",
    agentMemberId: moka,
  };
  const create = async (body: EventInput) =>
    server.browser.post(`/api/workspaces/${ws}/planned-events`, body);
  return { ws, humanId, input, create, script, start };
}

test("a weekly event shows every week and can be removed", async () => {
  const { ws, input, create, start } = await setUp();
  const created = plannedEventsSchema.parse(await (await create(input)).json());
  expect(created.events).toMatchObject([{ title: "Revue", mine: true }]);
  const later = start.getTime() + 14 * 86_400_000;
  const from = new Date(later - 3_600_000).toISOString();
  const to = new Date(later + 3_600_000).toISOString();
  const agenda = agendaSchema.parse(
    await (
      await server.browser.get(
        `/api/workspaces/${ws}/agenda?from=${from}&to=${to}`,
      )
    ).json(),
  );
  expect(agenda.items.filter((item) => item.kind === "planned")).toMatchObject([
    { title: "Revue" },
  ]);
  await server.browser.get(`/api/planned-events/${created.events[0]?.id}`, {
    method: "DELETE",
  });
  expect(
    server.db.select().from(schedule).where(eq(schedule.kind, "event")).all(),
  ).toEqual([]);
});

test("when it starts, the agent answers in the private conversation", async () => {
  const { ws, input, create, script } = await setUp();
  const [event] = plannedEventsSchema.parse(
    await (await create({ ...input, repeat: "none" })).json(),
  ).events;
  await server.runs.idle();
  script.current = sequenceModel([{ text: "Voici la revue." }]);
  const wakes = createWakes({
    db: server.db,
    logger: pino({ level: "silent" }),
    runs: server.runs,
    notify: () => undefined,
  });
  await wakes.onDue({
    id: "due",
    workspaceId: ws,
    kind: "event",
    refId: event?.id ?? "",
    nodeId: null,
    payload: null,
    scheduledAt: new Date(),
  });
  const messages = server.db.select().from(message).all();
  const ask = messages.find((row) => row.bodyMd.includes(input.description));
  expect(ask?.hidden).toBe(true);
  expect(
    messages.filter((row) => row.threadId === ask?.threadId && !row.hidden),
  ).toContainEqual(expect.objectContaining({ bodyMd: "Voici la revue." }));
});

test("an event keeps its place and invited members, and the agenda shows the place", async () => {
  const { ws, humanId, input, create } = await setUp();
  const location = "12 rue des Lilas, Lyon";
  const created = plannedEventsSchema.parse(
    await (
      await create({
        ...input,
        repeat: "none",
        location,
        participants: [humanId],
      })
    ).json(),
  );
  expect(created.events[0]).toMatchObject({
    location,
    participants: [humanId],
  });
  const listed = plannedEventsSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${ws}/planned-events`)
    ).json(),
  );
  expect(listed.events[0]).toMatchObject({
    location,
    participants: [humanId],
  });
  const from = new Date(
    new Date(input.start).getTime() - 3_600_000,
  ).toISOString();
  const to = new Date(
    new Date(input.start).getTime() + 3_600_000,
  ).toISOString();
  const agenda = agendaSchema.parse(
    await (
      await server.browser.get(
        `/api/workspaces/${ws}/agenda?from=${from}&to=${to}`,
      )
    ).json(),
  );
  expect(agenda.items.find((item) => item.kind === "planned")).toMatchObject({
    title: input.title,
    location,
  });
});

test("someone invited who left no longer keeps the event from changing", async () => {
  const { ws, humanId, input, create } = await setUp();
  await addMember(server, ws);
  const lea =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(isNotNull(member.userId), ne(member.id, humanId)))
      .get()?.id ?? "";
  const [event] = plannedEventsSchema.parse(
    await (await create({ ...input, participants: [humanId, lea] })).json(),
  ).events;
  const path = `/api/planned-events/${event?.id}`;
  const change = (participants: string[]) =>
    send(server.browser, path, "PUT", {
      ...input,
      title: "Bilan",
      participants,
    });
  expect((await change([humanId, "nobody"])).status).toBe(400);
  server.db.delete(member).where(eq(member.id, lea)).run();
  const changed = await change([humanId, lea]);
  expect(changed.status).toBe(200);
  expect(plannedEventsSchema.parse(await changed.json()).events).toMatchObject([
    { title: "Bilan", participants: [humanId] },
  ]);
});

test("a single event in the past, or ending before it starts, is refused", async () => {
  const { input, create } = await setUp();
  const past = new Date(Date.now() - 3_600_000).toISOString();
  const single = { ...input, repeat: "none" as const, start: past };
  expect((await create(single)).status).toBe(400);
  expect((await create({ ...input, end: input.start })).status).toBe(400);
});

test("repetitions follow the wall clock of the workspace", () => {
  const monday = new Date("2026-12-07T08:30:00Z");
  expect(cronOf("weekly", monday, "Europe/Paris")).toBe("30 9 * * Mon");
  expect(cronOf("monthly", monday, "Europe/Paris")).toBe("30 9 7 * *");
  expect(cronOf("weekdays", monday, "UTC")).toBe("30 8 * * 1-5");
  expect(cronOf("none", monday, "UTC")).toBeNull();
});
