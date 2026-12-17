import { type Canvas, canvasNoteSchema, canvasPageSchema } from "@felis/shared";
import { expect, test } from "vitest";
import {
  addPage,
  boardsOn,
  moveBoard,
  notesOn,
  openPage,
  removePage,
  renamePage,
} from "./design-pages.ts";

const board = (file: string, page?: string): Canvas["boards"][number] => ({
  file,
  title: file,
  x: 0,
  y: 0,
  w: 390,
  h: 844,
  ...(page && { page }),
});
const note = (id: string, page?: string) =>
  canvasNoteSchema.parse({ id, x: 0, y: 0, text: id, page });
const nameOf = (number: number) => `Page ${number}`;

const paged: Canvas = {
  pages: [
    { id: "home", name: "Accueil" },
    { id: "signup", name: "Inscription" },
    { id: "empty", name: "Page 4" },
  ],
  boards: [
    board("home.html"),
    board("signup.html", "signup"),
    board("lost.html", "gone"),
  ],
  notes: [note("n1"), note("n2", "signup"), note("n3", "gone")],
};

const files = (canvas: Canvas, page: string | undefined) =>
  boardsOn(canvas, page).map((each) => each.file);
const ids = (canvas: Canvas, page: string | undefined) =>
  notesOn(canvas, page).map((each) => each.id);

test("a page shows its boards and notes, the first those of no known page", () => {
  expect(files(paged, "home")).toEqual(["home.html", "lost.html"]);
  expect(files(paged, "signup")).toEqual(["signup.html"]);
  expect(ids(paged, "home")).toEqual(["n1", "n3"]);
  expect(ids(paged, "signup")).toEqual(["n2"]);
  expect(openPage(paged, undefined)?.id).toBe("home");
  expect(openPage(paged, "gone")?.id).toBe("home");
  expect(openPage(paged, "signup")?.id).toBe("signup");
});

test("a design without pages shows everything", () => {
  const plain: Canvas = { boards: paged.boards, notes: paged.notes };
  expect(openPage(plain, undefined)).toBeUndefined();
  expect(files(plain, undefined)).toHaveLength(3);
  expect(ids(plain, undefined)).toEqual(["n1", "n2", "n3"]);
});

test("the first new page makes two, without moving a board", () => {
  const plain: Canvas = { boards: [board("home.html")] };
  const { layout, page } = addPage(plain, nameOf);
  expect(layout.pages.map((each) => each.name)).toEqual(["Page 1", "Page 2"]);
  expect(layout.moves).toEqual([]);
  expect(page).toBe(layout.pages[1]?.id);
  const next = { ...plain, pages: layout.pages };
  expect(files(next, layout.pages[0]?.id)).toEqual(["home.html"]);
  expect(files(next, page)).toEqual([]);
});

test("a new page has its own id and a name not taken", () => {
  let canvas = paged;
  for (let i = 0; i < 20; i += 1) {
    canvas = { ...canvas, pages: addPage(canvas, nameOf).layout.pages };
  }
  const pages = canvas.pages ?? [];
  expect(pages[3]?.name).toBe("Page 5");
  expect(new Set(pages.map((each) => each.id)).size).toBe(23);
  expect(new Set(pages.map((each) => each.name)).size).toBe(23);
  for (const each of pages) {
    expect(canvasPageSchema.safeParse(each).success).toBe(true);
  }
});

test("an empty page is removed, another renamed", () => {
  expect(removePage(paged, "empty")).toEqual({
    pages: paged.pages?.slice(0, 2),
    moves: [],
  });
  expect(renamePage(paged, "signup", "Entrée").pages[1]).toEqual({
    id: "signup",
    name: "Entrée",
  });
});

test("moving a board says which one goes where", () => {
  expect(moveBoard(paged, "home.html", "empty")).toEqual({
    pages: paged.pages,
    moves: [{ file: "home.html", page: "empty" }],
  });
});
