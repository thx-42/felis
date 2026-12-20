// Follow-ups after a read document: proposed in Today, sure deadlines added
// to the agenda, then calendar reminders and mail requests chosen by the person.
import { followUpSchema, z } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import {
  activityEntry,
  boardCard,
  cardAssignee,
  followUp as followUpTable,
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

/** The follow-up became the reading agent's own card, woken three days before. */
function expectAgentTask(server: ReaderScene["server"], title: string) {
  const row = server.db.select().from(followUpTable).get();
  expect(row).toMatchObject({ status: "done", question: null });
  const card = server.db
    .select()
    .from(boardCard)
    .where(eq(boardCard.id, row?.cardId ?? ""))
    .get();
  expect(card?.title).toBe(title);
  expect(card?.descriptionMd).toContain("documents/courrier-caf.txt");
  const assigned = server.db
    .select()
    .from(cardAssignee)
    .where(eq(cardAssignee.cardId, card?.id ?? ""))
    .all();
  expect(assigned.map((one) => one.memberId)).toEqual([row?.agentMemberId]);
  const wake = server.db
    .select()
    .from(schedule)
    .where(eq(schedule.kind, "card"))
    .get();
  expect(wake?.refId).toBe(row?.agentMemberId);
  expect(wake?.nextAt).toEqual(new Date("2099-01-12T08:00:00.000Z"));
}

/** A follow-up the agent cannot take on alone: it asks first. */
const asking = (overrides: Partial<Reply> = {}) =>
  followUp({ question: "Tu veux que je réponde par mail ?", ...overrides });

test("a sure follow-up becomes the agent's own task, woken three days before, with its agenda entry", async () => {
  scene = await readScene(followUp());
  const { server, ws, humanId } = scene;
  expect(await listFollowUps(server, ws)).toHaveLength(0);
  expectAgentTask(server, "Répondre à la CAF");
  const events = eventsOf(server, ws);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    title: "Répondre à la CAF",
    createdByMemberId: humanId,
    startsAt: new Date("2099-01-15T08:00:00.000Z"),
    endsAt: new Date("2099-01-15T09:00:00.000Z"),
    repeat: "none",
  });
  const logs = server.db
    .select()
    .from(activityEntry)
    .where(
      and(
        eq(activityEntry.workspaceId, ws),
        eq(activityEntry.kind, "calendar"),
      ),
    )
    .all();
  expect(logs[0]).toMatchObject({
    summaryKey: "calendarCreated",
    objectId: events[0]?.id,
    forMemberId: humanId,
  });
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
  const doubtful = (await listFollowUps(server, ws)).find(
    (item) => item.title === "Signer le bail",
  );
  expect(doubtful?.done.calendar).toBeNull();
  expect(eventsOf(server, ws)).toHaveLength(1);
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
    done: { calendar: "alone", reminder: true, mail: true },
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
