// An agent reads and writes the agenda in the name of the human it talks to.
import { dmResponseSchema, eventInputSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { member, user } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { eventTool } from "./event-tools.ts";
import { createEvent, eventsOf, findEvent } from "./planned-events.ts";
import { workspaceWithMoka } from "./testing.ts";
import { wakeupTool } from "./wakeup-tool.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function soon(hours = 24) {
  const start = new Date(Date.now() + hours * 3_600_000);
  start.setUTCSeconds(0, 0);
  return start;
}

function input(start: Date, title = "Revue") {
  return eventInputSchema.parse({
    title,
    description: "Fais la revue de la semaine.",
    start: start.toISOString(),
    end: new Date(start.getTime() + 3_600_000).toISOString(),
    repeat: "weekly",
    agentMemberId: "unused",
  });
}

async function setUp() {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Bien reçu." }]).model,
  });
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const where = {
    db: server.db,
    registry: createSecretRegistry(),
    workspaceId: ws,
    agentMemberId: mokaId,
    threadId: dm.threadId,
  };
  const speak = async (bodyMd: string) => {
    await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
      bodyMd,
    });
    await server.runs.idle();
  };
  return { ws, humanId, mokaId, where, speak };
}

test("a planning turn writes nothing, neither an event nor a reminder", async () => {
  const { where, speak } = await setUp();
  await speak("/plan Organise la revue.");
  const { agentMemberId: _, ...event } = input(soon());
  expect(eventTool(where, "create_event", event).failed).toBe(true);
  expect(wakeupTool(where, { inMinutes: 5, note: "Revue" }).failed).toBe(true);
  expect(eventsOf(where.db, where.workspaceId)).toEqual([]);
});

test("an event created by the agent is written in its human's name", async () => {
  const { humanId, mokaId, where, speak } = await setUp();
  await speak("Crée un événement pour la revue.");
  const start = soon();
  const answer = eventTool(where, "create_event", {
    title: "Revue",
    description: "Fais la revue de la semaine.",
    start: start.toISOString(),
    end: new Date(start.getTime() + 3_600_000).toISOString(),
    repeat: "weekly",
    location: "Salle du bas",
  });
  expect(answer.failed).toBe(false);
  expect(eventsOf(where.db, where.workspaceId)).toMatchObject([
    {
      title: "Revue",
      repeat: "weekly",
      location: "Salle du bas",
      createdByMemberId: humanId,
      agentMemberId: mokaId,
    },
  ]);
  const listed = eventTool(where, "list_events", {});
  expect(JSON.parse(listed.text).events).toMatchObject([
    { title: "Revue", location: "Salle du bas" },
  ]);
});

test("the agent lists upcoming events with their ids and recurrence", async () => {
  const { ws, humanId, where } = await setUp();
  createEvent(
    where.db,
    { workspaceId: ws, memberId: humanId },
    { ...input(soon()), agentMemberId: where.agentMemberId },
  );
  const [event] = eventsOf(where.db, ws);
  const answer = eventTool(where, "list_events", {});
  expect(answer.failed).toBe(false);
  expect(JSON.parse(answer.text).events).toEqual([
    {
      id: event?.id,
      title: "Revue",
      start: event?.startsAt.toISOString(),
      end: event?.endsAt.toISOString(),
      repeat: "weekly",
      location: null,
    },
  ]);
});

test("an event written by another human cannot be deleted", async () => {
  const { ws, humanId, where, speak } = await setUp();
  await speak("Supprime la revue.");
  server.db
    .insert(user)
    .values({
      id: "lea",
      name: "Léa",
      email: "lea@example.test",
      handle: "lea",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
  server.db
    .insert(member)
    .values({
      id: "lea-seat",
      workspaceId: ws,
      userId: "lea",
      role: "member",
    })
    .run();
  createEvent(
    where.db,
    { workspaceId: ws, memberId: "lea-seat" },
    { ...input(soon()), agentMemberId: where.agentMemberId },
  );
  const [mine] = eventsOf(where.db, ws);
  const refused = eventTool(where, "delete_event", { id: mine?.id });
  expect(refused).toEqual({
    text: translate("fr", "runs:model.event.notYours"),
    failed: true,
  });
  expect(findEvent(where.db, mine?.id ?? "")).toBeDefined();
  // The thread's own human keeps the right to remove it.
  createEvent(
    where.db,
    { workspaceId: ws, memberId: humanId },
    { ...input(soon(48)), agentMemberId: where.agentMemberId },
  );
  const [, theirs] = eventsOf(where.db, ws);
  expect(eventTool(where, "delete_event", { id: theirs?.id }).failed).toBe(
    false,
  );
});

test("without a human in the thread, an event is refused", async () => {
  const { where } = await setUp();
  const start = soon();
  const answer = eventTool(where, "create_event", {
    title: "Revue",
    description: "Fais la revue.",
    start: start.toISOString(),
    end: new Date(start.getTime() + 3_600_000).toISOString(),
    repeat: "none",
  });
  expect(answer).toEqual({
    text: translate("fr", "runs:model.event.noHuman"),
    failed: true,
  });
  expect(eventsOf(where.db, where.workspaceId)).toEqual([]);
});
