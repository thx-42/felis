// The pages of a design: where a board is, and what a human may change (D-271).
import { boardPage, type Canvas, canvasSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { applyLayout } from "./design-pages.ts";

const home = {
  file: "home.html",
  title: "Accueil",
  x: 0,
  y: 0,
  w: 1440,
  h: 900,
  expand: "fill" as const,
};
const logo = { file: "logo.html", title: "Logo", x: 0, y: 0, w: 1080, h: 1080 };
const screens = { id: "screens", name: "Écrans" };
const brand = { id: "brand", name: "Logo" };
const spare = { id: "spare", name: "Brouillons" };
const canvas: Canvas = {
  boards: [home, { ...logo, page: "brand" }],
  pages: [screens, brand],
  notes: [{ id: "n1", x: 900, y: 0, text: "Garder le globe" }],
};

test("a board is on the page it names, or else on the first", () => {
  expect(boardPage({ boards: [home] }, home)).toBeUndefined();
  expect(boardPage(canvas, home)).toBe("screens");
  expect(boardPage(canvas, { ...home, page: "gone" })).toBe("screens");
  expect(boardPage(canvas, { ...home, page: "brand" })).toBe("brand");
});

test("pages are added and renamed, and the rest of the index stays", () => {
  const renamed = { id: "brand", name: "Identité" };
  const next = applyLayout(canvas, {
    pages: [screens, renamed, spare],
    moves: [],
  });
  expect(next).toEqual({ ...canvas, pages: [screens, renamed, spare] });
  expect(canvasSchema.parse(next)).toEqual(next);
});

test("a board moves to another page, even a new one", () => {
  const next = applyLayout(canvas, {
    pages: [screens, brand, spare],
    moves: [{ file: "home.html", page: "spare" }],
  });
  expect(next.boards).toEqual([
    { ...home, page: "spare" },
    { ...logo, page: "brand" },
  ]);
});

test("an empty page is removed, also one emptied by the same change", () => {
  const emptied = applyLayout(canvas, {
    pages: [screens],
    moves: [{ file: "logo.html", page: "screens" }],
  });
  expect(emptied.pages).toEqual([screens]);
  // Both sat at 0, 0: the board that arrives goes right of those there.
  expect(emptied.boards[1]).toEqual({ ...logo, page: "screens", x: 1520 });
  const wider = { ...canvas, pages: [screens, brand, spare] };
  const next = applyLayout(wider, { pages: [screens, brand], moves: [] });
  expect(next).toEqual(canvas);
});

test("a board stays on its page when another becomes the first", () => {
  const next = applyLayout(canvas, { pages: [brand, screens], moves: [] });
  expect(next.boards[0]).toEqual({ ...home, page: "screens" });
});

test("a page that holds a board is not removed", () => {
  // Named by the board, or holding it because it is the first.
  for (const pages of [[screens], [brand]]) {
    expect(() => applyLayout(canvas, { pages, moves: [] })).toThrow(
      expect.objectContaining({ code: "DESIGN_PAGE_NOT_EMPTY" }),
    );
  }
});

test("a move names a board and a page of the design", () => {
  const move = (file: string, page: string) => () =>
    applyLayout(canvas, {
      pages: [screens, brand],
      moves: [{ file, page }],
    });
  expect(move("home.html", "spare")).toThrow(
    expect.objectContaining({ key: "artifacts:errors.unknownPage" }),
  );
  expect(move("gone.html", "brand")).toThrow(
    expect.objectContaining({ key: "artifacts:errors.unknownBoard" }),
  );
});

test("two pages do not share an id", () => {
  const twice = { ...canvas, pages: [screens, { ...brand, id: "screens" }] };
  expect(canvasSchema.safeParse(twice).success).toBe(false);
});
