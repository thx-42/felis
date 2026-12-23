import type { Canvas } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { tellBoard } from "./design-bridge.ts";
import { isTyping } from "./design-history.ts";
import { Icon } from "./design-icons.tsx";
import type { DesignState } from "./design-queries.ts";
import { type LayerActions, LayersTree } from "./layers-panel.tsx";
import type { DesignEditor } from "./use-design-editor.ts";
import type { DesignOps } from "./use-design-ops.ts";

/** Delete or Backspace removes the picked elements, but never while typing. */
export function useRemoveKey(editor: DesignEditor, ops: DesignOps | undefined) {
  const { picks, setPicked } = editor;
  useEffect(() => {
    const board = picks[0]?.board;
    if (board === undefined || !ops) return;
    const listen = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (isTyping(event.target)) return;
      event.preventDefault();
      setPicked(undefined);
      void ops.structure(
        board,
        picks.map((each) => ({ op: "remove", id: each.id })),
      );
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [picks, ops, setPicked]);
}

/**
 * What the layer rows do on a board. Hiding, copying or deleting a picked
 * layer does it to every picked one, as one version.
 */
function layerActions(
  board: string,
  editor: DesignEditor,
  ops: DesignOps,
): LayerActions {
  const picked = editor.picks
    .filter((each) => each.board === board)
    .map((each) => each.id);
  const targets = (id: number) => (picked.includes(id) ? picked : [id]);
  const done = () => editor.setPicked(undefined);
  return {
    onPick: (id, add) =>
      tellBoard(editor.frameOf(board), { kind: "pickId", id, add }),
    onMove: (id, parent, index) => {
      done();
      void ops.structure(board, { op: "move", id, parent, index });
    },
    onHide: (id, hidden) =>
      void ops.structure(
        board,
        targets(id).map((each) => ({ op: "hide", id: each, hidden })),
      ),
    onRename: (id, name) =>
      void ops.structure(board, { op: "rename", id, name }),
    onDuplicate: (id) => {
      const ids = targets(id);
      done();
      void ops.structure(
        board,
        ids.map((each) => ({ op: "duplicate", id: each })),
      );
    },
    onRemove: (id) => {
      const ids = targets(id);
      done();
      void ops.structure(
        board,
        ids.map((each) => ({ op: "remove", id: each })),
      );
    },
  };
}

/** The layers of the board at hand, foldable, at the top of the panel. */
export function LayersSection({
  canvas,
  design,
  editor,
  ops,
}: {
  canvas: Canvas;
  design: DesignState | undefined;
  editor: DesignEditor;
  ops: DesignOps;
}) {
  const { t } = useTranslation("artifacts");
  const [open, setOpen] = useState(true);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const pickedBoard = editor.picked?.board;
  useEffect(() => {
    if (pickedBoard !== undefined) setChosen(pickedBoard);
  }, [pickedBoard]);
  // One chosen on another page is not at hand any more.
  const here = canvas.boards.some((each) => each.file === chosen);
  const board = pickedBoard ?? (here ? chosen : canvas.boards[0]?.file);
  if (board === undefined || !design) return null;
  const titleOf = (file: string) =>
    canvas.boards.find((each) => each.file === file)?.title ?? file;
  return (
    <section className="grid gap-1 border-b border-line px-3 py-2">
      <div className="flex h-6 items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1 text-xs font-semibold text-ink-2"
        >
          <span className={open ? "" : "-rotate-90"}>
            <Icon name="chevron" size={14} />
          </span>
          {t("design.layers.title")}
        </button>
        {canvas.boards.length > 1 ? (
          <ButtonMenu
            label={t("design.layers.board")}
            className="btn btn-ghost btn-sm max-w-32"
            entries={canvas.boards.map((each) => ({
              label: each.title,
              onSelect: () => {
                editor.setPicked(undefined);
                setChosen(each.file);
              },
            }))}
          >
            <span className="truncate">{titleOf(board)}</span>
            <Icon name="chevron" size={14} />
          </ButtonMenu>
        ) : null}
      </div>
      {open ? (
        <LayersTree
          layers={design.layers[board] ?? []}
          selected={editor.picks
            .filter((each) => each.board === board)
            .map((each) => each.id)}
          actions={layerActions(board, editor, ops)}
        />
      ) : null}
    </section>
  );
}
