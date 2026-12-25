import type { Canvas } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import type { Pin, Tool } from "./board-node.tsx";
import {
  boardNodes,
  editorHandlers,
  type Handlers,
  titleOfBoard,
  useNotes,
} from "./canvas-nodes.ts";
import type { DesignComment } from "./design-queries.ts";
import { useComments } from "./design-queries.ts";
import { ExportMenu } from "./export-menu.tsx";
import { type Previewable, useArtifactFiles } from "./queries.ts";
import { useDesignEditor, useSaveDesign } from "./use-design-editor.ts";
import { useDesignHistory } from "./use-design-history.ts";
import { useDesignTools } from "./use-design-tools.ts";
import { useOpenPage } from "./use-open-page.ts";

/** The tool at hand, the comment being written, the board shown alone. */
function useUi() {
  const [tool, setTool] = useState<Tool>("select");
  const [pin, setPin] = useState<Pin | undefined>(undefined);
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const [panel, setPanel] = useState(true);
  return {
    tool,
    setTool,
    pin,
    setPin,
    focused,
    setFocused,
    panel,
    togglePanel: () => setPanel((open) => !open),
    /** What is open on a board closes. */
    close: () => {
      setPin(undefined);
      setFocused(undefined);
    },
  };
}

/** What a hand change does: it is saved, and it is a step to undo. */
function useSaving(artifactId: string, editVersion: number | undefined) {
  const history = useDesignHistory(artifactId, editVersion);
  const saving = useSaveDesign(artifactId, editVersion, history.edited);
  return { history, saving };
}

/** The editor at work on the open page: what is saved, picked and noted. */
function useEditing({
  view,
  canvas,
  editVersion,
  member,
  onTool,
  onLeave,
}: {
  view: Previewable;
  canvas: Canvas;
  editVersion: number | undefined;
  member: boolean;
  onTool: (tool: Tool) => void;
  onLeave: () => void;
}) {
  const artifactId = view.artifact.id;
  const editable = member && editVersion !== undefined;
  const { history, saving } = useSaving(artifactId, editVersion);
  const save = saving.mutate;
  const editor = useDesignEditor(save);
  const pages = useOpenPage({ canvas, editor, editable, save, onLeave });
  const notes = useNotes(canvas, pages.page?.id, editable, save);
  const tools = useDesignTools({
    artifactId,
    shown: view.version ?? editVersion,
    editVersion,
    member,
    editor,
    onTool,
    onVersion: history.edited,
  });
  return { editable, history, saving, editor, pages, notes, tools };
}

/** The boards with what the hand does on them, and the open page's notes. */
function canvasNodes(
  view: Previewable,
  canvas: Canvas,
  comments: DesignComment[],
  hands: Pick<Handlers, "tool" | "editable" | "onPin" | "onFull">,
  { editor, pages, notes, tools }: ReturnType<typeof useEditing>,
) {
  const { insert: onInsert, draw: onDraw } = tools;
  const handlers = {
    ...hands,
    ...editorHandlers(editor),
    onInsert,
    onDraw,
  };
  const boards = boardNodes(
    canvas,
    view.contentUrl,
    comments,
    handlers,
    pages.page?.id,
    pages.moveTo,
  );
  return [...boards, ...notes.nodes];
}

/** The export choices, from the files of the version shown. */
function useExport(
  view: Previewable,
  editor: ReturnType<typeof useDesignEditor>,
  boards: Canvas["boards"],
) {
  const version = view.version;
  const files = useArtifactFiles(
    view.artifact.id,
    version ?? 0,
    version !== undefined,
  );
  const boardFile = editor.picked?.board ?? boards[0]?.file;
  const source = files.data?.files.find(
    (each) => each.path === boardFile,
  )?.content;
  return (
    <ExportMenu
      title={view.artifact.title}
      file={boardFile}
      source={source}
      files={files.data?.files ?? []}
      boards={boards.map((board) => board.file)}
      png={editor.png}
      className="m-bt m-sm"
    />
  );
}

export function useStudioRuntime({
  view,
  canvas,
  member,
  editVersion,
}: {
  view: Previewable;
  canvas: Canvas;
  member: boolean;
  editVersion: number | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const desktop = useDesktop();
  const { panel, pin, togglePanel, ...ui } = useUi();
  const { tool, setTool, setPin, focused, setFocused } = ui;
  const comments = useComments(view.artifact.id, member).data?.comments ?? [];
  const editing = useEditing({
    view,
    canvas,
    editVersion,
    member,
    onTool: setTool,
    onLeave: ui.close,
  });
  const { editable, history, saving, editor, pages, notes, tools } = editing;
  const { page, visible } = pages;
  const hands = { tool, editable, onPin: setPin, onFull: setFocused };
  const nodes = canvasNodes(view, canvas, comments, hands, editing);
  const titleOf = titleOfBoard(canvas);
  const { design } = tools;
  const askProps = { view, canvas, editor, focused, design, page, editable };
  const exportMenu = useExport(view, editor, canvas.boards);
  const first = visible.boards[0]?.file;
  return {
    t,
    desktop,
    panel,
    pin,
    setPin,
    tool,
    setTool,
    focused,
    setFocused,
    togglePanel,
    editable,
    history,
    comments,
    saving,
    editor,
    pages,
    notes,
    tools,
    nodes,
    titleOf,
    askProps,
    exportMenu,
    first,
  };
}

export type StudioRuntime = ReturnType<typeof useStudioRuntime>;
