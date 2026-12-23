// The order of cards survives an archive, a move into its place and a restore.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { boardCard, member, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { boardsOf } from "./board-boards.ts";
import { createCard, updateCard } from "./board-cards.ts";
import { readBoard } from "./board-read.ts";

let db: Database;
let cleanup: () => Promise<void>;
const ws = "ws";
const seat = "m1";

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
});
afterEach(() => cleanup());

test("a restored card whose place was taken still lets a card in between", () => {
  const boardId = boardsOf(db, ws)[0]?.id ?? "";
  const [todo, doing] = readBoard(db, ws, boardId, false).columns;
  if (!todo || !doing) throw new Error("missing default columns");
  const add = (title: string, columnId: string) =>
    createCard(db, ws, seat, { columnId, title }).id;
  const a = add("A", todo.id);
  const b = add("B", todo.id);
  const c = add("C", doing.id);
  const d = add("D", doing.id);

  updateCard(db, ws, seat, b, { archived: true });
  updateCard(db, ws, seat, c, { move: { columnId: todo.id, index: 1 } });
  updateCard(db, ws, seat, b, { archived: false });
  updateCard(db, ws, seat, d, { move: { columnId: todo.id, index: 2 } });

  const cards = readBoard(db, ws, boardId, false).cards.filter(
    (card) => card.columnId === todo.id,
  );
  expect(cards.map((card) => card.id)).toEqual([a, c, d, b]);
  const keys = db
    .select({ position: boardCard.position })
    .from(boardCard)
    .where(eq(boardCard.columnId, todo.id))
    .all();
  expect(new Set(keys.map((row) => row.position)).size).toBe(4);
});

test("a card moved and restored at once keeps the place asked for", () => {
  const boardId = boardsOf(db, ws)[0]?.id ?? "";
  const [todo, doing] = readBoard(db, ws, boardId, false).columns;
  if (!todo || !doing) throw new Error("missing default columns");
  const add = (title: string, columnId: string) =>
    createCard(db, ws, seat, { columnId, title }).id;
  add("A", todo.id);
  const b = add("B", todo.id);
  const c = add("C", doing.id);
  const d = add("D", doing.id);
  updateCard(db, ws, seat, b, { archived: true });
  updateCard(db, ws, seat, b, {
    archived: false,
    move: { columnId: doing.id, index: 0 },
  });
  const cards = readBoard(db, ws, boardId, false).cards.filter(
    (card) => card.columnId === doing.id,
  );
  expect(cards.map((card) => card.id)).toEqual([b, c, d]);
});
