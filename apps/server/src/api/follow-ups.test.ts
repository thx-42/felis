// Follow-ups after a read document: proposed in Today; agenda entries, reminders
// and mail requests only once the person chooses them.
import { followUpSchema, z } from "@felis/shared";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import {
  activityEntry,
  boardCard,
  message,
  plannedEvent,
  schedule,
} from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { send } from "./people-testing.ts";
import {
  invoice,
  type ReaderScene,
  readerScene,
} from "./testing-people-docs.ts";

let scene: ReaderScene;

afterEach(async () => {
  await idle();
  await scene?.server.cleanup();
});

type Reply = NonNullable<Parameters<typeof invoice>[2]>;
const listSchema = z.array(followUpSchema);

function followUp(overrides: Partial<Reply> = {}): Reply {
  return {
    title: "Répondre à la CAF",
    due: "2099-01-15",
    dueConfidence: 95,
    replyTo: "caf@example.test",
    replyConfidence: 95,
    ...overrides,
  };
}

async function readScene(
  reply: Reply,
  name = "courrier-caf.txt",
): Promise<ReaderScene> {
  const created = await readerScene();
  created.setReply(invoice([], "2026-12-10", reply));
  const response = await created.upload(
    created.server.browser,
    name,
    "Courrier de la CAF.",
  );
  expect(response.status).toBe(201);
  await idle();
  return created;
}

async function listFollowUps(server: ReaderScene["server"], ws: string) {
  const response = await server.browser.get(`/api/workspaces/${ws}/follow-ups`);
  return listSchema.parse(await response.json());
}

function eventsOf(server: ReaderScene["server"], ws: string) {
  return server.db
    .select()
    .from(plannedEvent)
    .where(eq(plannedEvent.workspaceId, ws))
    .all();
}

/** A follow-up with a question to the person. */
const asking = (overrides: Partial<Reply> = {}) =>
  followUp({ question: "Tu veux que je réponde par mail ?", ...overrides });

function calendarLogs(server: ReaderScene["server"], ws: string) {
  return server.db
    .select()
    .from(activityEntry)
    .where(
      and(
        eq(activityEntry.workspaceId, ws),
        eq(activityEntry.kind, "calendar"),
      ),
    )
    .all();
}

test("a follow-up is only proposed, whatever its confidence: nothing enters the agenda", async () => {
  scene = await readScene(followUp());
  const { server, ws } = scene;
  const wakes = server.db.select().from(schedule).all();
  const listed = await listFollowUps(server, ws);
  expect(listed).toHaveLength(1);
  expect(listed[0]).toMatchObject({
    title: "Répondre à la CAF",
    status: "proposed",
    document: { path: "documents/courrier-caf.txt", name: "courrier-caf.txt" },
    dueDate: "2099-01-15",
    dueConfidence: 95,
    replyTo: "caf@example.test",
    replyConfidence: 95,
    done: { calendar: null, reminder: false, mail: false },
  });
  expect(eventsOf(server, ws)).toHaveLength(0);
  scene.setReply(
    invoice(
      [],
      "2026-12-11",
      followUp({
        title: "Signer le bail",
        due: "2099-02-01",
        dueConfidence: 70,
        replyTo: null,
        replyConfidence: 0,
      }),
    ),
  );
  const second = await scene.upload(server.browser, "bail.txt", "Bail.");
  expect(second.status).toBe(201);
  await idle();
  // Nothing to answer or to write, and years ahead: it waits for its time.
  expect(await listFollowUps(server, ws)).toHaveLength(1);
  expect(eventsOf(server, ws)).toHaveLength(0);
  // An agenda entry wakes an agent on the file's words: none without a click.
  expect(server.db.select().from(schedule).all()).toEqual(wakes);
});

test("a follow-up the agent must ask about stays in Today with its question", async () => {
  scene = await readScene(asking({ title: "Payer la MSA" }));
  const listed = await listFollowUps(scene.server, scene.ws);
  expect(listed).toMatchObject([
    { title: "Payer la MSA", question: "Tu veux que je réponde par mail ?" },
  ]);
  expect(scene.server.db.select().from(boardCard).all()).toHaveLength(0);
});

test("deciding creates the day-before reminder and a mail request to the agent; another person gets 404", async () => {
  scene = await readScene(asking());
  const { server, ws, humanId, leaBrowser } = scene;
  const id = (await listFollowUps(server, ws))[0]?.id;
  if (!id) throw new Error("missing follow-up");
  const path = `/api/follow-ups/${id}/decide`;
  const refused = await send(leaBrowser, path, "POST", {
    calendar: false,
    reminder: false,
    mail: false,
  });
  expect(refused.status).toBe(404);
  const decided = await send(server.browser, path, "POST", {
    calendar: true,
    reminder: true,
    mail: true,
  });
  expect(decided.status).toBe(200);
  expect(followUpSchema.parse(await decided.json())).toMatchObject({
    status: "done",
    done: { calendar: "chosen", reminder: true, mail: true },
  });
  const events = eventsOf(server, ws);
  expect(events).toHaveLength(2);
  expect(
    events.find((event) => event.title === "Répondre à la CAF"),
  ).toBeDefined();
  expect(
    events.find((event) => event.title.startsWith("Rappel")),
  ).toMatchObject({
    title: "Rappel : Répondre à la CAF",
    startsAt: new Date("2099-01-14T08:00:00.000Z"),
    endsAt: new Date("2099-01-14T09:00:00.000Z"),
    createdByMemberId: humanId,
    repeat: "none",
  });
  expect(calendarLogs(server, ws)[0]).toMatchObject({
    summaryKey: "calendarCreated",
    forMemberId: humanId,
  });
  const sent = server.db
    .select()
    .from(message)
    .where(eq(message.authorMemberId, humanId))
    .all();
  const request = sent.find((row) => row.bodyMd.includes("caf@example.test"));
  expect(request?.bodyMd).toContain("mail_send");
  expect(request?.bodyMd).toContain("documents/courrier-caf.txt");
  const decisions = server.db
    .select()
    .from(activityEntry)
    .where(
      and(
        eq(activityEntry.workspaceId, ws),
        eq(activityEntry.objectType, "followUp"),
      ),
    )
    .all();
  expect(decisions[0]).toMatchObject({
    summaryKey: "followUpDecided",
    forMemberId: humanId,
  });
});

test("a reminder already past is refused and the card stays to answer", async () => {
  scene = await readScene(asking({ due: "2020-01-15" }));
  const { server, ws } = scene;
  const listed = await listFollowUps(server, ws);
  expect(listed[0]?.done.calendar).toBeNull();
  const path = `/api/follow-ups/${listed[0]?.id}/decide`;
  const body = { calendar: false, reminder: true, mail: false };
  const refused = await send(server.browser, path, "POST", body);
  expect(refused.status).toBe(400);
  expect(await listFollowUps(server, ws)).toHaveLength(1);
  expect(eventsOf(server, ws)).toHaveLength(0);
});

test("a request that cannot be posted leaves the card to answer", async () => {
  scene = await readScene(followUp());
  const { server, ws } = scene;
  const id = (await listFollowUps(server, ws))[0]?.id;
  const before = eventsOf(server, ws).length;
  server.db.run(sql`CREATE TRIGGER no_message BEFORE INSERT ON message
    BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
  const body = { calendar: false, reminder: true, mail: true };
  const path = `/api/follow-ups/${id}/decide`;
  expect((await send(server.browser, path, "POST", body)).status).toBe(500);
  expect(await listFollowUps(server, ws)).toHaveLength(1);
  expect(eventsOf(server, ws)).toHaveLength(before);
});
