import {
  agendaSchema,
  boardSchema,
  boardsSchema,
  cardDetailSchema,
  plannedEventsSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { boardTool } from "../board/board-tools.ts";
import { member, user } from "../db/schema.ts";
import { createWakes } from "../proactive/agent-wakes.ts";
import { createScheduler } from "../proactive/scheduler.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createEventReminders } from "../push/event-reminders.ts";
import type { PushNotice } from "../push/pusher.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setUp() {
  server = await createSignedInApp();
  const found = await workspaceWithMoka(server);
  const moka =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, found.agentId))
      .get()?.id ?? "";
  const base = `/api/workspaces/${found.ws}`;
  const send = (path: string, method: string, body?: unknown) =>
    server.browser.get(`${base}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  const [first] = boardsSchema.parse(
    await (await send("/boards", "GET")).json(),
  ).boards;
  if (!first) throw new Error("missing default board");
  const board = boardSchema.parse(
    await (await send(`/boards/${first.id}`, "GET")).json(),
  );
  return { ...found, moka, base, send, board };
}

test("a card's due date is set, changed and cleared, and a card without one still reads", async () => {
  const { send, board } = await setUp();
  const todo = board.columns[0]?.id ?? "";
  const created = cardDetailSchema.parse(
    await (
      await send("/board/cards", "POST", {
        columnId: todo,
        title: "Sans échéance",
      })
    ).json(),
  );
  expect(created.dueDate).toBeNull();
  const read = cardDetailSchema.parse(
    await (await send(`/board/cards/${created.id}`, "GET")).json(),
  );
  expect(read.dueDate).toBeNull();

  const dated = cardDetailSchema.parse(
    await (
      await send(`/board/cards/${created.id}`, "PATCH", {
        dueDate: "2026-12-24",
      })
    ).json(),
  );
  expect(dated.dueDate).toBe("2026-12-24");
  const changed = cardDetailSchema.parse(
    await (
      await send(`/board/cards/${created.id}`, "PATCH", {
        dueDate: "2027-01-05",
      })
    ).json(),
  );
  expect(changed.dueDate).toBe("2027-01-05");
  const listed = boardSchema.parse(
    await (await send(`/boards/${board.id}`, "GET")).json(),
  );
  expect(listed.cards.find((card) => card.id === created.id)?.dueDate).toBe(
    "2027-01-05",
  );
  const cleared = cardDetailSchema.parse(
    await (
      await send(`/board/cards/${created.id}`, "PATCH", { dueDate: null })
    ).json(),
  );
  expect(cleared.dueDate).toBeNull();
});

test("the board tools accept and return a card's due date", async () => {
  const { ws, moka, board } = await setUp();
  const where = { db: server.db, workspaceId: ws, agentMemberId: moka };
  const made = boardTool(where, "create_card", {
    column: board.columns[0]?.name ?? "À faire",
    title: "Rendre le dossier",
    dueDate: "2026-12-31",
  });
  expect(made.failed).toBe(false);
  const cardId = made.cardId ?? "";
  const created = JSON.parse(
    boardTool(where, "read_card", { id: cardId }).text,
  ) as { dueDate: string | null };
  expect(created.dueDate).toBe("2026-12-31");
  const updated = boardTool(where, "update_card", {
    id: cardId,
    dueDate: "2027-02-01",
  });
  expect(updated.failed).toBe(false);
  const changed = JSON.parse(
    boardTool(where, "read_card", { id: cardId }).text,
  ) as { dueDate: string | null };
  expect(changed.dueDate).toBe("2027-02-01");
  const listed = JSON.parse(boardTool(where, "list_board", {}).text) as {
    columns: { cards: { id: string; dueDate: string | null }[] }[];
  };
  expect(
    listed.columns
      .flatMap((column) => column.cards)
      .find((card) => card.id === cardId)?.dueDate,
  ).toBe("2027-02-01");
  expect(
    boardTool(where, "update_card", { id: cardId, dueDate: null }).failed,
  ).toBe(false);
  const cleared = JSON.parse(
    boardTool(where, "read_card", { id: cardId }).text,
  ) as { dueDate: string | null };
  expect(cleared.dueDate).toBeNull();
});

test("an event keeps its colour and reminder, and refuses an invalid colour", async () => {
  const { moka, send } = await setUp();
  const start = "2099-01-07T08:00:00.000Z";
  const input = {
    title: "Revue",
    description: "Fais la revue.",
    start,
    end: "2099-01-07T09:00:00.000Z",
    repeat: "weekly",
    agentMemberId: moka,
    color: 305,
    reminder: "hour1",
  };
  const created = plannedEventsSchema.parse(
    await (await send("/planned-events", "POST", input)).json(),
  );
  expect(created.events[0]).toMatchObject({ color: 305, reminder: "hour1" });
  const bad = await send("/planned-events", "POST", { ...input, color: 123 });
  expect(bad.status).toBe(400);
  const from = new Date("2099-01-07T07:00:00Z").toISOString();
  const to = new Date("2099-01-07T10:00:00Z").toISOString();
  const agenda = agendaSchema.parse(
    await (await send(`/agenda?from=${from}&to=${to}`, "GET")).json(),
  );
  expect(agenda.items.find((item) => item.kind === "planned")?.color).toBe(305);
});

function wakeDeps(
  sent: { userId: string; notice: PushNotice }[],
  onNotice?: (workspaceId: string, userId: string) => void,
) {
  const pusher = {
    notifyUser: async (userId: string, notice: PushNotice) => {
      sent.push({ userId, notice });
    },
  };
  return createWakes({
    db: server.db,
    logger: pino({ level: "silent" }),
    runs: server.runs,
    notify: () => undefined,
    remindEvent: createEventReminders({
      db: server.db,
      pusher,
      onNotice: (workspaceId, userId) => onNotice?.(workspaceId, userId),
    }),
  });
}

const tickAt = async (wakes: ReturnType<typeof wakeDeps>, at: string) => {
  const scheduler = createScheduler({
    db: server.db,
    logger: pino({ level: "silent" }),
    now: () => new Date(at),
    heartbeatOf: () => null,
    onDue: (due) => wakes.onDue(due),
  });
  await scheduler.tick();
};

test("a reminder rings once at the right time and not again after a restart", async () => {
  const { ws, moka, send } = await setUp();
  const input = {
    title: "Dîner",
    description: "Réserver la table.",
    start: "2099-01-07T08:00:00.000Z",
    end: "2099-01-07T09:00:00.000Z",
    repeat: "none",
    agentMemberId: moka,
    color: 50,
    reminder: "hour1",
  };
  expect((await send("/planned-events", "POST", input)).status).toBe(201);
  const userId = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  const sent: { userId: string; notice: PushNotice }[] = [];
  const notices: string[] = [];
  const wakes = wakeDeps(sent, (_ws, id) => void notices.push(id));

  await tickAt(wakes, "2099-01-07T06:30:00.000Z");
  expect(sent).toEqual([]);
  await tickAt(wakes, "2099-01-07T07:00:00.000Z");
  expect(sent).toHaveLength(1);
  expect(sent[0]?.userId).toBe(userId);
  expect(sent[0]?.notice).toMatchObject({
    title: "Rappel : Dîner",
    url: `/w/${ws}/agenda`,
  });
  expect(notices).toEqual([userId]);
  await tickAt(wakes, "2099-01-07T07:05:00.000Z");
  expect(sent).toHaveLength(1);
});

test("a repeating event reminds for each occurrence and never twice", async () => {
  const { moka, send } = await setUp();
  const input = {
    title: "Point du matin",
    description: "Faire le point.",
    start: "2099-01-07T08:00:00.000Z",
    end: "2099-01-07T08:30:00.000Z",
    repeat: "daily",
    agentMemberId: moka,
    color: 275,
    reminder: "min10",
  };
  expect((await send("/planned-events", "POST", input)).status).toBe(201);
  const sent: { userId: string; notice: PushNotice }[] = [];
  const wakes = wakeDeps(sent);
  await tickAt(wakes, "2099-01-07T07:50:00.000Z");
  expect(sent).toHaveLength(1);
  await tickAt(wakes, "2099-01-07T07:55:00.000Z");
  expect(sent).toHaveLength(1);
  await tickAt(wakes, "2099-01-08T07:50:00.000Z");
  expect(sent).toHaveLength(2);
  await tickAt(wakes, "2099-01-08T07:56:00.000Z");
  expect(sent).toHaveLength(2);
  expect(sent.every((one) => one.notice.tag?.startsWith("event-"))).toBe(true);
  expect(sent[0]?.notice.tag).not.toBe(sent[1]?.notice.tag);
});
