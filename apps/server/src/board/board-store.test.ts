// The board store's rules: default boards and columns, order, assignees, archive (D-132, D-133).
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { agentGroup, boardCard, member, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { boardsOf, createBoard, deleteBoard } from "./board-boards.ts";
import { addComment, createCard, updateCard } from "./board-cards.ts";
import { deleteColumn } from "./board-columns.ts";
import { readBoard, readCard } from "./board-read.ts";
import { cardIndex } from "./card-index.ts";

let db: Database;
let cleanup: () => Promise<void>;
const ws = "ws";
const seat = "m1";
const groupId = "group-1";

beforeEach(async () => {
  ({ db, cleanup } = await createTestDatabase());
  db.insert(workspace)
    .values({
      id: ws,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: new Date(),
    })
    .run();
  db.insert(member)
    .values({ id: seat, workspaceId: ws, agentId: "agent-1", role: "member" })
    .run();
  db.insert(agentGroup)
    .values({
      id: groupId,
      workspaceId: ws,
      name: "Design",
      color: "blue",
      chiefMemberId: null,
      position: 0,
      createdAt: new Date(),
    })
    .run();
});
afterEach(() => cleanup());

function boardRow() {
  const [first] = boardsOf(db, ws);
  if (!first) throw new Error("missing default board");
  return first;
}

const columns = () => readBoard(db, ws, boardRow().id, false).columns;

test("the first read creates Général with the four columns in the workspace's language", () => {
  const board = boardRow();
  expect(board.name).toBe("Général");
  const read = readBoard(db, ws, board.id, false);
  expect(read.name).toBe("Général");
  expect(read.columns.map((column) => column.name)).toEqual([
    "À faire",
    "En cours",
    "À tester",
    "Fait",
  ]);
  expect(read.columns[0]?.description).toBe(
    "Prête à être prise : personne n'a commencé.",
  );
  expect(read.cards).toEqual([]);

  db.insert(workspace)
    .values({
      id: "en",
      name: "Home",
      icon: "H",
      locale: "en",
      timezone: "UTC",
      createdAt: new Date(),
    })
    .run();
  const [english] = boardsOf(db, "en");
  if (!english) throw new Error("missing default board");
  expect(english.name).toBe("General");
  expect(
    readBoard(db, "en", english.id, false).columns.map((column) => column.name),
  ).toEqual(["To do", "In progress", "To test", "Done"]);
});

test("a second board gets its own four columns and comes last", () => {
  const general = boardRow();
  const project = createBoard(db, ws, { name: "Projet B" });
  expect(boardsOf(db, ws).map((board) => board.name)).toEqual([
    "Général",
    "Projet B",
  ]);
  const read = readBoard(db, ws, project, false);
  expect(read.name).toBe("Projet B");
  expect(read.columns.map((column) => column.name)).toEqual([
    "À faire",
    "En cours",
    "À tester",
    "Fait",
  ]);
  expect(read.columns[0]?.id).not.toBe(
    readBoard(db, ws, general.id, false).columns[0]?.id,
  );
});

test("the last board cannot go; deleting another removes its cards", () => {
  const general = boardRow();
  expect(() => deleteBoard(db, ws, general.id)).toThrow(
    expect.objectContaining({ key: "api:errors.boardLastBoard" }),
  );

  const project = createBoard(db, ws, { name: "Projet B" });
  const [todo] = readBoard(db, ws, project, false).columns;
  if (!todo) throw new Error("missing default columns");
  const card = createCard(db, ws, seat, { columnId: todo.id, title: "Perdue" });
  deleteBoard(db, ws, project);
  expect(boardsOf(db, ws).map((board) => board.name)).toEqual(["Général"]);
  expect(
    db.select().from(boardCard).where(eq(boardCard.id, card.id)).get(),
  ).toBeUndefined();
});

test("a card cannot move to a column of another board", () => {
  const general = boardRow();
  const [todo] = readBoard(db, ws, general.id, false).columns;
  if (!todo) throw new Error("missing default columns");
  const project = createBoard(db, ws, { name: "Projet B" });
  const [otherTodo] = readBoard(db, ws, project, false).columns;
  if (!otherTodo) throw new Error("missing default columns");
  const card = createCard(db, ws, seat, { columnId: todo.id, title: "Reste" });

  expect(() =>
    updateCard(db, ws, seat, card.id, {
      move: { columnId: otherTodo.id, index: 0 },
    }),
  ).toThrow(expect.objectContaining({ key: "api:errors.boardOtherBoard" }));
});

test("a move keeps the requested order and records both column names", () => {
  const [todo, doing] = columns();
  if (!todo || !doing) throw new Error("missing default columns");
  const first = createCard(db, ws, seat, { columnId: todo.id, title: "A" });
  const second = createCard(db, ws, seat, { columnId: todo.id, title: "B" });
  const third = createCard(db, ws, seat, { columnId: todo.id, title: "C" });

  updateCard(db, ws, seat, third.id, {
    move: { columnId: doing.id, index: 0 },
  });
  updateCard(db, ws, seat, second.id, {
    move: { columnId: doing.id, index: 0 },
  });

  const board = readBoard(db, ws, boardRow().id, false);
  expect(
    board.cards
      .filter((card) => card.columnId === doing.id)
      .map((card) => card.title),
  ).toEqual(["B", "C"]);
  expect(board.cards.find((card) => card.id === first.id)?.columnId).toBe(
    todo.id,
  );
  expect(readCard(db, ws, second.id).activity).toContainEqual(
    expect.objectContaining({
      kind: "moved",
      from: "À faire",
      to: "En cours",
    }),
  );
});

test("a member and a group are assigned, then the group is unassigned", () => {
  const [todo] = columns();
  if (!todo) throw new Error("missing default columns");
  const created = createCard(db, ws, seat, {
    columnId: todo.id,
    title: "Revue",
    assignees: [
      { kind: "member", memberId: seat },
      { kind: "group", groupId },
    ],
  });
  expect(created.added).toEqual([
    { kind: "member", memberId: seat },
    { kind: "group", groupId },
  ]);

  const updated = updateCard(db, ws, seat, created.id, {
    assignees: [{ kind: "member", memberId: seat }],
  });
  expect(updated.added).toEqual([]);
  const detail = readCard(db, ws, created.id);
  expect(detail.assignees).toEqual([{ kind: "member", memberId: seat }]);
  expect(detail.activity).toContainEqual(
    expect.objectContaining({
      kind: "unassigned",
      assignee: { kind: "group", groupId },
    }),
  );
  expect(() =>
    updateCard(db, ws, seat, created.id, {
      assignees: [{ kind: "member", memberId: "nobody" }],
    }),
  ).toThrow(expect.objectContaining({ code: "INVALID_REQUEST" }));
});

test("a comment is counted and the checklist follows the description", () => {
  const [todo] = columns();
  if (!todo) throw new Error("missing default columns");
  const { id } = createCard(db, ws, seat, {
    columnId: todo.id,
    title: "Tâche",
    description: "- [x] a\n- [ ] b",
  });
  addComment(db, ws, seat, id, "**Note**");

  const card = readCard(db, ws, id);
  expect(card.checklist).toEqual({ done: 1, total: 2 });
  expect(card.comments).toBe(1);
  expect(card.activity.at(-1)).toMatchObject({
    kind: "comment",
    body: "**Note**",
  });

  const boardId = boardRow().id;
  updateCard(db, ws, seat, id, { archived: true });
  expect(
    readBoard(db, ws, boardId, false).cards.map((entry) => entry.id),
  ).not.toContain(id);
  expect(
    readBoard(db, ws, boardId, true).cards.map((entry) => entry.id),
  ).toContain(id);
  updateCard(db, ws, seat, id, { archived: false });
  expect(
    readBoard(db, ws, boardId, false).cards.map((entry) => entry.id),
  ).toContain(id);
});

test("the card index names the board and the column, board then column order", () => {
  const general = boardRow();
  const [todo] = readBoard(db, ws, general.id, false).columns;
  if (!todo) throw new Error("missing default columns");
  const first = createCard(db, ws, seat, { columnId: todo.id, title: "A" });
  const project = createBoard(db, ws, { name: "Projet B" });
  const [projectTodo] = readBoard(db, ws, project, false).columns;
  if (!projectTodo) throw new Error("missing default columns");
  const columnId = projectTodo.id;
  createCard(db, ws, seat, { columnId, title: "B" });
  const hidden = createCard(db, ws, seat, { columnId, title: "Cachée" });
  updateCard(db, ws, seat, hidden.id, { archived: true });

  expect(cardIndex(db, ws).cards).toEqual([
    {
      id: first.id,
      title: "A",
      boardId: general.id,
      boardName: "Général",
      columnName: "À faire",
    },
    expect.objectContaining({
      title: "B",
      boardId: project,
      boardName: "Projet B",
      columnName: "À faire",
    }),
  ]);
});

test("a non-empty column leaves only with a target; the last one stays", () => {
  const [todo, doing, testing, done] = columns();
  if (!todo || !doing || !testing || !done) {
    throw new Error("missing default columns");
  }
  const card = createCard(db, ws, seat, {
    columnId: doing.id,
    title: "Part",
  });

  expect(() => deleteColumn(db, ws, doing.id, {})).toThrow(
    expect.objectContaining({ code: "COLUMN_NOT_EMPTY" }),
  );
  deleteColumn(db, ws, doing.id, { moveCardsTo: done.id });
  expect(
    db
      .select()
      .from(boardCard)
      .all()
      .find((row) => row.id === card.id)?.columnId,
  ).toBe(done.id);

  deleteColumn(db, ws, todo.id, {});
  deleteColumn(db, ws, testing.id, {});
  expect(() => deleteColumn(db, ws, done.id, {})).toThrow(
    expect.objectContaining({ key: "api:errors.boardLastColumn" }),
  );
});
