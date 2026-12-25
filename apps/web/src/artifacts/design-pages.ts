// The pages of a design as the editor shows and changes them (D-271).
import {
  boardPage,
  type Canvas,
  type CanvasNote,
  type CanvasPage,
} from "@felis/shared";
import { v4 as uuid } from "uuid";

/** A change of pages, as `POST /api/artifacts/:id/edits` takes it. */
export type Layout = {
  pages: CanvasPage[];
  moves: { file: string; page: string }[];
};

/** As many as `canvasPagesSchema` takes. */
export const maxPages = 40;

/** The page shown: the one asked for, else the first; none without pages. */
export function openPage(
  canvas: Canvas,
  wanted: string | undefined,
): CanvasPage | undefined {
  const pages = canvas.pages ?? [];
  return pages.find((page) => page.id === wanted) ?? pages[0];
}

/** The boards of a page; all of them for a design without pages. */
export function boardsOn(
  canvas: Canvas,
  page: string | undefined,
): Canvas["boards"] {
  return canvas.boards.filter((board) => boardPage(canvas, board) === page);
}

/** The notes of a page: one that names no page there is on the first. */
export function notesOn(
  canvas: Canvas,
  page: string | undefined,
): CanvasNote[] {
  return (canvas.notes ?? []).filter(
    (note) => openPage(canvas, note.page)?.id === page,
  );
}

function newPageId(pages: CanvasPage[]): string {
  const taken = new Set(pages.map((page) => page.id));
  let id = uuid().slice(0, 8);
  while (taken.has(id)) id = uuid().slice(0, 8);
  return id;
}

/** The first "Page n" after those there are that no page is named. */
function freeName(pages: CanvasPage[], nameOf: (number: number) => string) {
  const taken = new Set(pages.map((page) => page.name));
  let number = pages.length + 1;
  while (taken.has(nameOf(number))) number += 1;
  return nameOf(number);
}

/**
 * One more page, and its id to open it. A design without pages gets two: the
 * first keeps every board, which name no page, so none has to move.
 */
export function addPage(
  canvas: Canvas,
  nameOf: (number: number) => string,
): { layout: Layout; page: string } {
  const pages = [...(canvas.pages ?? [])];
  if (pages.length === 0) {
    pages.push({ id: newPageId(pages), name: nameOf(1) });
  }
  const added = { id: newPageId(pages), name: freeName(pages, nameOf) };
  return { layout: { pages: [...pages, added], moves: [] }, page: added.id };
}

export function renamePage(canvas: Canvas, id: string, name: string): Layout {
  const pages = (canvas.pages ?? []).map((page) =>
    page.id === id ? { ...page, name } : page,
  );
  return { pages, moves: [] };
}

/** Without a page; the server refuses one that still holds a board. */
export function removePage(canvas: Canvas, id: string): Layout {
  const pages = (canvas.pages ?? []).filter((page) => page.id !== id);
  return { pages, moves: [] };
}

export function moveBoard(canvas: Canvas, file: string, page: string): Layout {
  return { pages: canvas.pages ?? [], moves: [{ file, page }] };
}
