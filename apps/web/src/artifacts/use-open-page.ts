import type { Canvas } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { moveEntries } from "./canvas-nodes.ts";
import { boardsOn, openPage } from "./design-pages.ts";
import type { DesignChange, DesignEditor } from "./use-design-editor.ts";

/**
 * The page open in the editor (D-271), the design as it shows it, and what
 * moves a board to another one.
 */
export function useOpenPage({
  canvas,
  editor,
  editable,
  save,
  onLeave,
}: {
  canvas: Canvas;
  editor: DesignEditor;
  editable: boolean;
  save: (change: DesignChange) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const [wanted, setWanted] = useState<string | undefined>(undefined);
  const page = openPage(canvas, wanted);
  // What is picked or open on a board does not follow it out of sight.
  const leave = () => {
    editor.setPicks([]);
    editor.setWriting(undefined);
    onLeave();
  };
  const open = (id: string) => {
    leave();
    setWanted(id);
  };
  const move = (change: DesignChange) => {
    leave();
    save(change);
  };
  const moveTo = editable
    ? moveEntries(canvas, page?.id, t("design.pageMove"), move)
    : undefined;
  const visible = { ...canvas, boards: boardsOn(canvas, page?.id) };
  return { page, open, moveTo, visible };
}
