import type { Canvas } from "@felis/shared";
import { ReactFlowProvider } from "@xyflow/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAsk } from "./ask-layer.tsx";
import type { Pin, Tool } from "./board-node.tsx";
import {
  boardNodes,
  editorHandlers,
  type Handlers,
  titleOfBoard,
  useNotes,
} from "./canvas-nodes.ts";
import { DesignHeader } from "./design-header.tsx";
import { DesignPanel } from "./design-panel.tsx";
import {
  type DesignComment,
  useCanvas,
  useComments,
} from "./design-queries.ts";
import { Stage } from "./design-stage.tsx";
import type { Previewable } from "./queries.ts";
import { useDesignEditor, useSaveDesign } from "./use-design-editor.ts";
import { useDesignHistory } from "./use-design-history.ts";
import { useDesignTools } from "./use-design-tools.ts";
import { useOpenPage } from "./use-open-page.ts";

/** The tool at hand, the comment being written, the board shown alone. */
function useUi() {
  const [tool, setTool] = useState<Tool>("select");
  const [pin, setPin] = useState<Pin | undefined>(undefined);
  const [focused, setFocused] = useState<string | undefined>(undefined);
  // Open beside the canvas on a wide screen; on a phone, over it once asked.
  const [panel, setPanel] = useState(
    () => !window.matchMedia("(max-width: 767px)").matches,
  );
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

function CanvasBody({
  view,
  canvas,
  signedIn,
  member,
  editVersion,
}: {
  view: Previewable;
  canvas: Canvas;
  signedIn: boolean;
  member: boolean;
  editVersion: number | undefined;
}) {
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
  const { page, open, visible } = pages;
  const hands = { tool, editable, onPin: setPin, onFull: setFocused };
  const nodes = canvasNodes(view, canvas, comments, hands, editing);
  const titleOf = titleOfBoard(canvas);
  const { design } = tools;
  const asked = { view, canvas, editor, focused, design, page, editable };
  const ask = useAsk(asked);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DesignHeader
        title={view.artifact.title}
        canvas={canvas}
        page={page}
        onPage={open}
        onLayout={(layout) => saving.mutate({ layout })}
        tool={tool}
        editable={editable}
        history={history}
        onFocus={setFocused}
        onTool={setTool}
        panel={panel}
        onPanel={togglePanel}
      />
      <div className="relative flex min-h-0 flex-1">
        <Stage
          view={view}
          signedIn={signedIn}
          nodes={nodes}
          page={page?.id}
          tool={editable ? tool : undefined}
          onTool={setTool}
          saving={saving}
          notes={notes}
          pin={pin}
          focused={focused}
          files={visible.boards}
          titleOf={titleOf}
          onPin={setPin}
          onFocus={setFocused}
          {...ask}
        />
        <DesignPanel
          open={panel}
          view={view}
          canvas={visible}
          files={canvas.boards.map((board) => board.file)}
          comments={comments}
          editor={editor}
          {...tools}
          editable={editable}
          titleOf={titleOf}
          save={saving.mutate}
        />
      </div>
    </div>
  );
}

/**
 * A design: its boards on a canvas that pans and zooms (D-123), changed by
 * hand at its latest version (D-126).
 */
export function DesignCanvas({
  view,
  signedIn,
  member,
  editVersion,
}: {
  view: Previewable;
  signedIn: boolean;
  member: boolean;
  /** The latest version, when it is the one shown and may be changed. */
  editVersion?: number | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const canvas = useCanvas(view.contentUrl);
  if (!canvas.data) {
    return (
      <p className="t3 p-4 text-sm">
        {canvas.error ? t("design.broken") : t("panel.loading")}
      </p>
    );
  }
  return (
    <ReactFlowProvider>
      <CanvasBody
        view={view}
        canvas={canvas.data}
        signedIn={signedIn}
        member={member}
        editVersion={editVersion}
      />
    </ReactFlowProvider>
  );
}
