// The board's HTTP routes: boards, default columns, moves, assignees, comments, archive.
import {
  boardSchema,
  boardsSchema,
  cardDetailSchema,
  orgSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createCard, updateCard } from "../board/board-cards.ts";
import { member } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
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
  const boards = async () =>
    boardsSchema.parse(await (await send("/boards", "GET")).json());
  const firstBoard = async () => {
    const [board] = (await boards()).boards;
    if (!board) throw new Error("missing default board");
    return board;
  };
  const openBoard = async (id: string, archived = false) =>
    boardSchema.parse(
      await (
        await send(`/boards/${id}${archived ? "?archived=1" : ""}`, "GET")
      ).json(),
    );
  return {
    ...found,
    moka,
    send,
    boards,
    firstBoard,
    openBoard,
  };
}

test("the first read creates Général with four default columns in French", async () => {
  const { boards, firstBoard, openBoard } = await setUp();
  expect((await boards()).boards.map((board) => board.name)).toEqual([
    "Général",
  ]);
  const board = await openBoard((await firstBoard()).id);
  expect(board.name).toBe("Général");
  expect(board.columns.map((column) => column.name)).toEqual([
    "À faire",
    "En cours",
    "À tester",
    "Fait",
  ]);
  expect(board.cards).toEqual([]);
});

test("cards move between columns and keep the requested order", async () => {
  const { send, firstBoard, openBoard } = await setUp();
  const board = await openBoard((await firstBoard()).id);
  const todo = board.columns[0]?.id ?? "";
  const doing = board.columns[1]?.id ?? "";
  const cards = [];
  for (const title of ["A", "B", "C"]) {
    const response = await send("/board/cards", "POST", {
      columnId: todo,
      title,
    });
    cards.push(cardDetailSchema.parse(await response.json()));
  }
  const second = cards[1];
  const third = cards[2];
  await send(`/board/cards/${third?.id}`, "PATCH", {
    move: { columnId: doing, index: 0 },
  });
  await send(`/board/cards/${second?.id}`, "PATCH", {
    move: { columnId: doing, index: 0 },
  });

  const after = await openBoard(board.id);
  expect(
    after.cards
      .filter((card) => card.columnId === doing)
      .map((card) => card.title),
  ).toEqual(["B", "C"]);
  const detail = cardDetailSchema.parse(
    await (await send(`/board/cards/${second?.id}`, "GET")).json(),
  );
  expect(detail.activity).toContainEqual(
    expect.objectContaining({
      kind: "moved",
      from: "À faire",
      to: "En cours",
    }),
  );
});

test("a member and a group are assigned, then an unknown member is refused", async () => {
  const { ws, send, moka, humanId, firstBoard, openBoard } = await setUp();
  const org = orgSchema.parse(
    await (
      await send("/org/groups", "POST", {
        name: "Design",
        color: "blue",
        memberIds: [moka],
      })
    ).json(),
  );
  const groupId = org.groups[0]?.id ?? "";
  const board = await openBoard((await firstBoard()).id);
  const todo = board.columns[0]?.id ?? "";

  const created = createCard(server.db, ws, humanId, {
    columnId: todo,
    title: "Revue",
    assignees: [
      { kind: "member", memberId: moka },
      { kind: "group", groupId },
    ],
  });
  expect(created.added).toHaveLength(2);
  const updated = updateCard(server.db, ws, humanId, created.id, {
    assignees: [{ kind: "member", memberId: moka }],
  });
  expect(updated.added).toEqual([]);

  const detail = cardDetailSchema.parse(
    await (await send(`/board/cards/${created.id}`, "GET")).json(),
  );
  expect(detail.activity).toContainEqual(
    expect.objectContaining({
      kind: "unassigned",
      assignee: { kind: "group", groupId },
    }),
  );
  const refused = await send(`/board/cards/${created.id}`, "PATCH", {
    assignees: [{ kind: "member", memberId: "nobody" }],
  });
  expect(refused.status).toBe(400);
});

test("a Markdown checklist and a comment reach the card", async () => {
  const { send, firstBoard, openBoard } = await setUp();
  const board = await openBoard((await firstBoard()).id);
  const todo = board.columns[0]?.id ?? "";
  const created = cardDetailSchema.parse(
    await (
      await send("/board/cards", "POST", {
        columnId: todo,
        title: "Tâche",
        description: "- [x] a\n- [ ] b",
      })
    ).json(),
  );
  const commented = cardDetailSchema.parse(
    await (
      await send(`/board/cards/${created.id}/comments`, "POST", {
        body: "**Note**",
      })
    ).json(),
  );
  expect(commented.checklist).toEqual({ done: 1, total: 2 });
  expect(commented.comments).toBe(1);
  expect(commented.activity).toContainEqual(
    expect.objectContaining({ kind: "comment", body: "**Note**" }),
  );
});

test("archiving hides a card from the board until it is restored", async () => {
  const { send, firstBoard, openBoard } = await setUp();
  const board = await openBoard((await firstBoard()).id);
  const todo = board.columns[0]?.id ?? "";
  const created = cardDetailSchema.parse(
    await (
      await send("/board/cards", "POST", { columnId: todo, title: "Vieille" })
    ).json(),
  );
  await send(`/board/cards/${created.id}`, "PATCH", { archived: true });

  const active = await openBoard(board.id);
  expect(active.cards.map((card) => card.id)).not.toContain(created.id);
  const archived = await openBoard(board.id, true);
  expect(archived.cards.map((card) => card.id)).toContain(created.id);

  await send(`/board/cards/${created.id}`, "PATCH", { archived: false });
  expect((await openBoard(board.id)).cards.map((card) => card.id)).toContain(
    created.id,
  );
});

test("a column with cards needs a target; the last column cannot go", async () => {
  const { send, firstBoard, openBoard } = await setUp();
  const board = await openBoard((await firstBoard()).id);
  const [todo, doing, testing, done] = board.columns;
  if (!todo || !doing || !testing || !done) {
    throw new Error("missing default columns");
  }
  const created = cardDetailSchema.parse(
    await (
      await send("/board/cards", "POST", { columnId: doing.id, title: "Part" })
    ).json(),
  );

  expect((await send(`/board/columns/${doing.id}`, "DELETE")).status).toBe(409);
  const moved = await send(
    `/board/columns/${doing.id}?moveCardsTo=${done.id}`,
    "DELETE",
  );
  expect(moved.status).toBe(200);
  const afterMove = boardSchema.parse(await moved.json());
  expect(afterMove.cards.find((card) => card.id === created.id)?.columnId).toBe(
    done.id,
  );

  for (const column of [todo, testing]) {
    expect((await send(`/board/columns/${column.id}`, "DELETE")).status).toBe(
      200,
    );
  }
  const last = await send(`/board/columns/${done.id}`, "DELETE");
  expect(last.status).toBe(400);
  expect((await last.json()) as { code: string }).toMatchObject({
    code: "INVALID_REQUEST",
  });
});

test("a signed-in user who is not a member cannot read a board", async () => {
  const { ws, send, firstBoard } = await setUp();
  const board = await firstBoard();
  server.db.delete(member).where(eq(member.workspaceId, ws)).run();
  const response = await send(`/boards/${board.id}`, "GET");
  expect(response.status).toBe(404);
  expect((await response.json()) as { code: string }).toMatchObject({
    code: "NOT_FOUND",
  });
});
