import type { Canvas, CanvasNote } from "@felis/shared";
import { v4 as uuid } from "uuid";
import type { MenuEntry } from "../app-views/menu.tsx";
import type { BoardData, BoardNode } from "./board-node.tsx";
import { boardsOn, moveBoard, notesOn } from "./design-pages.ts";
import type { DesignComment } from "./design-queries.ts";
import type { NoteNode } from "./note-node.tsx";
import type { DesignChange, DesignEditor } from "./use-design-editor.ts";

export type Point = { x: number; y: number };

export type Handlers = Pick<
  BoardData,
  | "tool"
  | "editable"
  | "onPin"
  | "onFrame"
  | "frameOf"
  | "onWrite"
  | "onInsert"
  | "onDraw"
  | "onFull"
> & { writing: string | undefined };

/** What the boards need of the editor: their frames and the text being written. */
export function editorHandlers(editor: DesignEditor) {
  return {
    onFrame: editor.onFrame,
    frameOf: editor.frameOf,
    onWrite: editor.setWriting,
    writing: editor.writing,
  };
}

/** A board's title by its file. */
export const titleOfBoard = (canvas: Canvas) => (file: string) =>
  canvas.boards.find((board) => board.file === file)?.title ?? file;

/** "Move to…" the other pages, for who may change a design that has some. */
export function moveEntries(
  canvas: Canvas,
  page: string | undefined,
  label: string,
  save: (change: DesignChange) => void,
) {
  const others = (canvas.pages ?? []).filter((each) => each.id !== page);
  if (page === undefined || others.length === 0) return undefined;
  return (file: string): MenuEntry[] => [
    {
      label,
      entries: others.map((each) => ({
        id: each.id,
        label: each.name,
        onSelect: () => save({ layout: moveBoard(canvas, file, each.id) }),
      })),
    },
  ];
}

/**
 * A board of another page stays mounted, unseen: its own frame draws its PNG
 * and counts its styles.
 */
const offPage = { visibility: "hidden", pointerEvents: "none" } as const;

/** The nodes of the open page, those the view frames. */
export const shownNodes = (nodes: (BoardNode | NoteNode)[]) =>
  nodes.filter((node) => node.style !== offPage).map(({ id }) => ({ id }));

export function boardNodes(
  canvas: Canvas,
  contentUrl: string,
  comments: DesignComment[],
  { writing, ...handlers }: Handlers,
  page: string | undefined,
  moveTo?: (file: string) => MenuEntry[],
): BoardNode[] {
  const shown = new Set(boardsOn(canvas, page).map((board) => board.file));
  return canvas.boards.map((board) => ({
    id: board.file,
    type: "board",
    position: { x: board.x, y: board.y },
    draggable: false,
    ...(!shown.has(board.file) && { style: offPage }),
    data: {
      ...board,
      ...handlers,
      moveTo: moveTo?.(board.file),
      writing: writing === board.file,
      src: `${contentUrl}${board.file}`,
      comments: comments.filter((comment) => comment.board === board.file),
    },
  }));
}

/** The notes of the open page, each change saved as a version. */
export function useNotes(
  canvas: Canvas,
  page: string | undefined,
  editable: boolean,
  save: (change: DesignChange) => void,
) {
  const notes = canvas.notes ?? [];
  const change = (next: CanvasNote[]) => save({ notes: next });
  const add = (at: Point) => {
    if (!editable) return;
    const id = uuid().slice(0, 12);
    change([...notes, { id, ...at, text: "", ...(page && { page }) }]);
  };
  const move = (id: string, at: Point) =>
    change(notes.map((note) => (note.id === id ? { ...note, ...at } : note)));
  const nodes = noteNodes(notesOn(canvas, page), notes, editable, change);
  return { nodes, add, move };
}

function noteNodes(
  shown: CanvasNote[],
  notes: CanvasNote[],
  editable: boolean,
  change: (notes: CanvasNote[]) => void,
): NoteNode[] {
  return shown.map((note) => ({
    id: note.id,
    type: "note",
    position: { x: note.x, y: note.y },
    draggable: editable,
    data: {
      text: note.text,
      editable,
      onText: (id, text) =>
        change(
          notes.map((each) => (each.id === id ? { ...each, text } : each)),
        ),
      onRemove: (id) => change(notes.filter((each) => each.id !== id)),
    },
  }));
}
