import type { Board, BoardCard } from "@felis/shared";
import { describe, expect, test } from "vitest";
import { columnDropOf, dropOf } from "./board-dnd.ts";

function card(id: string, columnId: string): BoardCard {
  return {
    id,
    boardId: "b1",
    columnId,
    title: id,
    description: "",
    assignees: [],
    checklist: { done: 0, total: 0 },
    comments: 0,
    sessions: [],
    goal: null,
    archived: false,
    createdByMemberId: "member-1",
    updatedAt: "2026-12-07T00:00:00.000Z",
  };
}

const board: Board = {
  id: "b1",
  name: "Général",
  columns: [
    { id: "todo", name: "Todo", description: "" },
    { id: "doing", name: "Doing", description: "" },
    { id: "done", name: "Done", description: "" },
  ],
  cards: [
    card("a", "todo"),
    card("b", "todo"),
    card("c", "todo"),
    card("d", "doing"),
    card("e", "doing"),
  ],
};

describe("dropOf", () => {
  test("moves a card down to the place of the card it is dropped on", () => {
    expect(dropOf(board, "a", "c")).toEqual({ columnId: "todo", index: 2 });
  });

  test("moves a card up to the place of the card it is dropped on", () => {
    expect(dropOf(board, "c", "a")).toEqual({ columnId: "todo", index: 0 });
  });

  test("moves a card into another column at the over card's place", () => {
    expect(dropOf(board, "a", "e")).toEqual({ columnId: "doing", index: 1 });
  });

  test("drops a card at the end of an empty column", () => {
    expect(dropOf(board, "d", "done")).toEqual({ columnId: "done", index: 0 });
  });

  test("drops a card at the end of a column with cards", () => {
    expect(dropOf(board, "a", "doing")).toEqual({
      columnId: "doing",
      index: 2,
    });
  });

  test("ignores a drop on the card itself", () => {
    expect(dropOf(board, "a", "a")).toBeUndefined();
  });

  test("ignores an unknown target", () => {
    expect(dropOf(board, "a", "missing")).toBeUndefined();
  });
});

describe("columnDropOf", () => {
  test("returns the over column's index", () => {
    expect(columnDropOf(board, "todo", "done")).toBe(2);
    expect(columnDropOf(board, "done", "todo")).toBe(0);
  });

  test("ignores dropping a column on itself", () => {
    expect(columnDropOf(board, "todo", "todo")).toBeUndefined();
  });

  test("ignores an unknown column", () => {
    expect(columnDropOf(board, "missing", "todo")).toBeUndefined();
    expect(columnDropOf(board, "todo", "missing")).toBeUndefined();
  });
});
