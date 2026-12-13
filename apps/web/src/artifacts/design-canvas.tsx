import type { Canvas } from "@felis/shared";
import { ReactFlowProvider } from "@xyflow/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAsk } from "./ask-layer.tsx";
import type { Pin, Tool } from "./board-node.tsx";
import {
  boardNodes,
  editorHandlers,
  titleOfBoard,
  useNotes,
} from "./canvas-nodes.ts";
import { DesignHeader } from "./design-header.tsx";
import { DesignPanel } from "./design-panel.tsx";
import { useCanvas, useComments } from "./design-queries.ts";
import { Stage } from "./design-stage.tsx";
import type { Previewable } from "./queries.ts";
import { useDesignEditor, useSaveDesign } from "./use-design-editor.ts";
import { useDesignHistory } from "./use-design-history.ts";
import { useDesignTools } from "./use-design-tools.ts";

/** The tool at hand, the comment being written, the board shown alone. */
function useUi() {
  const [tool, setTool] = useState<Tool>("select");
  const [pin, setPin] = useState<Pin | undefined>(undefined);
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const [panel, setPanel] = useState(false);
  return {
    tool,
    setTool,
    pin,
    setPin,
    focused,
    setFocused,
    panel,
    togglePanel: () => setPanel((open) => !open),
  };
}

/** What a hand change does: it is saved, and it is a step to undo. */
function useSaving(artifactId: string, editVersion: number | undefined) {
  const history = useDesignHistory(artifactId, editVersion);
  const saving = useSaveDesign(artifactId, editVersion, history.edited);
  return { history, saving };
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
  const editable = member && editVersion !== undefined;
  const { panel, pin, togglePanel, ...ui } = useUi();
  const { tool, setTool, setPin, focused, setFocused } = ui;
  const comments = useComments(view.artifact.id, member).data?.comments ?? [];
  const { history, saving } = useSaving(view.artifact.id, editVersion);
  const editor = useDesignEditor(saving.mutate);
  const notes = useNotes(canvas.notes ?? [], editable, saving.mutate);
  const tools = useDesignTools({
    artifactId: view.artifact.id,
    shown: view.version ?? editVersion,
    editVersion,
    member,
    editor,
    onTool: setTool,
    onVersion: history.edited,
  });
  const { insert: onInsert, draw: onDraw } = tools;
  const hands = { ...editorHandlers(editor), onInsert, onDraw };
  const shown = { tool, editable, onPin: setPin, ...hands };
  const nodes = [
    ...boardNodes(canvas, view.contentUrl, comments, shown),
    ...notes.nodes,
  ];
  const titleOf = titleOfBoard(canvas);
  const ask = useAsk({ view, canvas, editor, focused, design: tools.design });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DesignHeader
        title={view.artifact.title}
        canvas={canvas}
        focused={focused !== undefined}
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
          tool={editable ? tool : undefined}
          onTool={setTool}
          saving={saving}
          notes={notes}
          pin={pin}
          focused={focused}
          titleOf={titleOf}
          onPin={setPin}
          onFocus={setFocused}
          {...ask}
        />
        <DesignPanel
          open={panel}
          view={view}
          canvas={canvas}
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
