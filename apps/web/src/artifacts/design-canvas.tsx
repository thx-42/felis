import type { Canvas } from "@felis/shared";
import { ReactFlowProvider } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useAsk } from "./ask-layer.tsx";
import { DesignHeader } from "./design-header.tsx";
import { DesignPanel } from "./design-panel.tsx";
import { useCanvas } from "./design-queries.ts";
import { Stage } from "./design-stage.tsx";
import { type StudioRuntime, useStudioRuntime } from "./design-studio.tsx";
import type { Previewable } from "./queries.ts";

type Ask = ReturnType<typeof useAsk>;

function StageNode({
  view,
  signedIn,
  runtime,
  ask,
}: {
  view: Previewable;
  signedIn: boolean;
  runtime: StudioRuntime;
  ask: Ask;
}) {
  const {
    editable,
    tool,
    setTool,
    saving,
    nodes,
    pages,
    pin,
    setPin,
    focused,
    setFocused,
    titleOf,
  } = runtime;
  return (
    <Stage
      view={view}
      signedIn={signedIn}
      nodes={nodes}
      page={pages.page?.id}
      tool={editable ? tool : undefined}
      onTool={setTool}
      saving={saving}
      notes={runtime.notes}
      pin={pin}
      focused={focused}
      files={pages.visible.boards}
      titleOf={titleOf}
      onPin={setPin}
      onFocus={setFocused}
      {...ask}
    />
  );
}

function PanelNode({
  view,
  runtime,
}: {
  view: Previewable;
  runtime: StudioRuntime;
}) {
  const { panel, pages, editor, tools, editable, titleOf, saving, comments } =
    runtime;
  return (
    <DesignPanel
      open={panel}
      view={view}
      canvas={pages.visible}
      files={pages.visible.boards.map((board) => board.file)}
      comments={comments}
      editor={editor}
      {...tools}
      editable={editable}
      titleOf={titleOf}
      save={saving.mutate}
    />
  );
}

function DesktopStudio({
  view,
  signedIn,
  runtime,
  ask,
}: {
  view: Previewable;
  signedIn: boolean;
  runtime: StudioRuntime;
  ask: Ask;
}) {
  return (
    <div
      className={cn(
        "relative flex min-h-0 flex-1",
        runtime.panel && "m-mkwithpanel",
      )}
    >
      <StageNode view={view} signedIn={signedIn} runtime={runtime} ask={ask} />
      <PanelNode view={view} runtime={runtime} />
    </div>
  );
}

function PhoneStudio({
  view,
  signedIn,
  runtime,
  ask,
}: {
  view: Previewable;
  signedIn: boolean;
  runtime: StudioRuntime;
  ask: Ask;
}) {
  const { t, first, setFocused, exportMenu } = runtime;
  return (
    <div className="m-dph m-sce">
      <div className="m-dpb m-mkflow">
        <StageNode
          view={view}
          signedIn={signedIn}
          runtime={runtime}
          ask={ask}
        />
      </div>
      <PanelNode view={view} runtime={runtime} />
      <div className="m-two m-dph-actions">
        {first ? (
          <button
            type="button"
            className="m-bt m-sm"
            onClick={() => setFocused(first)}
          >
            {t("design.fullscreen")}
          </button>
        ) : (
          <span />
        )}
        {exportMenu}
      </div>
    </div>
  );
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
  const runtime = useStudioRuntime({ view, canvas, member, editVersion });
  const ask = useAsk(runtime.askProps);
  const {
    desktop,
    pages,
    editable,
    history,
    saving,
    setFocused,
    panel,
    togglePanel,
    exportMenu,
  } = runtime;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <DesignHeader
        title={view.artifact.title}
        canvas={canvas}
        page={pages.page}
        editable={editable}
        onPage={pages.open}
        onLayout={(layout) => saving.mutate({ layout })}
        history={history}
        onFocus={setFocused}
        panel={panel}
        onPanel={togglePanel}
        {...(desktop ? { exportMenu } : {})}
      />
      {desktop ? (
        <DesktopStudio
          view={view}
          signedIn={signedIn}
          runtime={runtime}
          ask={ask}
        />
      ) : (
        <PhoneStudio
          view={view}
          signedIn={signedIn}
          runtime={runtime}
          ask={ask}
        />
      )}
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
      <p className="m-hint2 p-4">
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
