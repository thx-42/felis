import type { SidebarMember, WorkflowGraph } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Segmented, Switch } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Studio } from "../kit/studio.tsx";
import { useOnce } from "../lib/use-once.ts";
import { errorText } from "../settings/errors.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import type { StepState } from "./flow-model.ts";
import { IssueBanner } from "./issue-banner.tsx";
import type { RoomOption } from "./node-forms.tsx";
import { NodeSheet } from "./node-sheet.tsx";
import { PassagesSheet } from "./passages-sheet.tsx";
import { TimeRail } from "./time-rail.tsx";
import { WorkflowCanvas } from "./workflow-canvas.tsx";
import type { Editor, Look, View } from "./workflow-editor-model.ts";
import { WorkflowPhrase } from "./workflow-phrase.tsx";

function EditorBack({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("workflows");
  return (
    <Link
      to="/w/$workspaceId/workflows"
      params={{ workspaceId }}
      aria-label={t("editor.back")}
      className="m-round"
    >
      <Icon name="back" />
    </Link>
  );
}

function LaunchButton({ editor }: { editor: Editor }) {
  const { t } = useTranslation("workflows");
  const once = useOnce();
  const { detail, launch } = editor;
  return (
    <button
      type="button"
      className="m-bt m-go"
      disabled={detail.data === undefined || launch.isPending}
      onClick={() => once(() => launch.mutate())}
    >
      {t(launch.isPending ? "bar.launching" : "bar.launch")}
    </button>
  );
}

function ToolsBar({
  view,
  onView,
  active,
  activeDisabled,
  onActive,
  onPassages,
  passagesDisabled,
  error,
}: {
  view: View;
  onView: (view: View) => void;
  active: boolean;
  activeDisabled: boolean;
  onActive: (active: boolean) => void;
  onPassages: () => void;
  passagesDisabled: boolean;
  error: string | undefined;
}) {
  const { t } = useTranslation("workflows");
  return (
    <div className="wf-tools">
      <Segmented
        label={t("views.label")}
        value={view}
        options={[
          { id: "phrase", label: t("views.phrase") },
          { id: "canvas", label: t("views.canvas") },
        ]}
        onChange={onView}
      />
      <span className="wf-active">
        <Switch
          label={t("bar.active")}
          checked={active}
          disabled={activeDisabled}
          onChange={onActive}
        />
        {t("bar.active")}
      </span>
      <button
        type="button"
        className="m-bt m-sm"
        disabled={passagesDisabled}
        onClick={onPassages}
      >
        {t("bar.passages")}
      </button>
      {error === undefined ? null : (
        <p role="alert" className="wf-tools-error">
          {error}
        </p>
      )}
    </div>
  );
}

function PhraseSurface({
  graph,
  members,
  states,
  onChange,
  onEditNode,
  selectedNodeId,
  say,
}: {
  graph: WorkflowGraph;
  members: readonly SidebarMember[];
  states: Record<string, StepState> | undefined;
  onChange: (graph: WorkflowGraph) => void;
  onEditNode: (id: string) => void;
  selectedNodeId: string | undefined;
  say: string | undefined;
}) {
  return (
    <div className="m-sce m-cw wf-phrase-sce">
      <WorkflowPhrase
        graph={graph}
        members={members}
        states={states}
        onChange={onChange}
        onEditNode={onEditNode}
        selectedNodeId={selectedNodeId}
        say={say}
      />
    </div>
  );
}

function CanvasSurface({
  graph,
  states,
  onChange,
  agents,
  human,
  humans,
  rooms,
}: {
  graph: WorkflowGraph;
  states: Record<string, StepState> | undefined;
  onChange: (graph: WorkflowGraph) => void;
  agents: readonly string[];
  human: string;
  humans: readonly string[];
  rooms: readonly RoomOption[];
}) {
  return (
    <div className="m-sce wf-canvas-sce">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <WorkflowCanvas
          graph={graph}
          {...(states === undefined ? {} : { states })}
          onChange={onChange}
          agents={agents}
          human={human}
          humans={humans}
          rooms={rooms}
          className="min-h-0 flex-1"
        />
      </div>
    </div>
  );
}

function Surface({ editor, look }: { editor: Editor; look: Look }) {
  const { t } = useTranslation(["workflows", "common"]);
  const { detail, draft, view, states } = editor;
  if (detail.isPending || draft.graph === undefined) {
    return (
      <div className="m-sce">
        <p
          role={detail.isError ? "alert" : undefined}
          className="m-emp wf-editor-msg"
        >
          {detail.isError ? errorText(detail.error) : t("common:loading")}
        </p>
      </div>
    );
  }
  return (
    <>
      <IssueBanner issues={draft.issues} />
      {view === "phrase" ? (
        <PhraseSurface
          graph={draft.graph}
          members={look.members}
          // Lit only while looking at a past run: the words stay plain to write.
          states={editor.pickedRunId === undefined ? undefined : states}
          onChange={draft.changeGraph}
          onEditNode={(nodeId) => {
            editor.setSelected(nodeId);
            editor.setEditing(nodeId);
          }}
          selectedNodeId={editor.selected}
          say={
            editor.pickedRunId !== undefined && editor.shownRun !== undefined
              ? t(`phrase.run.${editor.shownRun.status}`)
              : undefined
          }
        />
      ) : (
        <CanvasSurface
          graph={draft.graph}
          states={states}
          onChange={draft.changeGraph}
          agents={look.agents}
          human={look.human}
          humans={look.humans}
          rooms={look.rooms}
        />
      )}
    </>
  );
}

function EditorSheets({
  workspaceId,
  id,
  editor,
  look,
}: {
  workspaceId: string;
  id: string;
  editor: Editor;
  look: Look;
}) {
  const { graph } = editor.draft;
  return (
    <>
      {editor.passages ? (
        <PassagesSheet
          workspaceId={workspaceId}
          workflowId={id}
          selectedRunId={editor.shownRun?.id}
          onSelect={(runId) => {
            editor.setPickedRunId(runId);
            editor.setPassages(false);
          }}
          onClose={() => editor.setPassages(false)}
        />
      ) : null}
      {look.editingNode === undefined || graph === undefined ? null : (
        <NodeSheet
          node={look.editingNode}
          graph={graph}
          agents={look.agents}
          humans={look.humans}
          rooms={look.rooms}
          onChange={editor.draft.changeGraph}
          onClose={() => {
            editor.setEditing(undefined);
            editor.setSelected(undefined);
          }}
        />
      )}
    </>
  );
}

export function EditorChrome({
  workspaceId,
  id,
  editor,
  look,
}: {
  workspaceId: string;
  id: string;
  editor: Editor;
  look: Look;
}) {
  const { t } = useTranslation(["workflows", "common"]);
  const { detail, draft, launch, save, saving } = editor;
  const error = launch.error ?? save.error;
  return (
    <Studio
      hue={look.hue}
      back={<EditorBack workspaceId={workspaceId} />}
      title={detail.data?.name ?? t("common:loading")}
      actions={<LaunchButton editor={editor} />}
      foot={
        <TimeRail
          runs={editor.runList}
          selectedRunId={editor.shownRun?.id}
          onSelect={editor.setPickedRunId}
          onLatest={() => editor.setPickedRunId(undefined)}
        />
      }
    >
      <ToolsBar
        view={editor.view}
        onView={editor.setView}
        active={detail.data?.active ?? false}
        activeDisabled={detail.data === undefined || saving}
        onActive={look.toggleActive}
        onPassages={() => editor.setPassages(true)}
        passagesDisabled={detail.data === undefined}
        error={error === null ? undefined : errorText(error)}
      />
      <Surface editor={editor} look={look} />
      <UnsavedBar
        dirty={draft.dirty}
        saving={draft.saving}
        blocked={draft.issues.length > 0}
        error={draft.error}
        onReset={draft.reset}
        onSave={draft.saveDraft}
      />
      <EditorSheets
        workspaceId={workspaceId}
        id={id}
        editor={editor}
        look={look}
      />
    </Studio>
  );
}
