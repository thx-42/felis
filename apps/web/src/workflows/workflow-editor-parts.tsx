import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Segmented, Switch } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { Studio } from "../kit/studio.tsx";
import { useOnce } from "../lib/use-once.ts";
import { errorText } from "../settings/errors.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { DeleteWorkflow } from "./delete-workflow.tsx";
import { NodeSheet } from "./node-sheet.tsx";
import { PassagesSheet } from "./passages-sheet.tsx";
import { ProposalBar } from "./proposal-bar.tsx";
import { useProposalStage } from "./proposal-stage.tsx";
import { useWorkflowTalk } from "./use-workflow-talk.ts";
import { EditorFoot } from "./workflow-editor-foot.tsx";
import type { Editor, Look, View } from "./workflow-editor-model.ts";
import { Surface } from "./workflow-editor-surface.tsx";
import { WorkflowTalkPanel } from "./workflow-talk.tsx";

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
      className="m-bt"
      disabled={detail.data === undefined || launch.isPending}
      onClick={() => once(() => launch.mutate())}
    >
      {t(launch.isPending ? "bar.launching" : "bar.launch")}
    </button>
  );
}

function TryButton({ editor }: { editor: Editor }) {
  const { t } = useTranslation("workflows");
  const { detail, draft, trial, runTrial } = editor;
  return (
    <button
      type="button"
      className="m-bt m-go"
      disabled={
        detail.data === undefined ||
        trial.isPending ||
        draft.dirty ||
        draft.saving
      }
      onClick={runTrial}
    >
      {t(trial.isPending ? "bar.trying" : "bar.try")}
    </button>
  );
}

function HeaderActions({ editor }: { editor: Editor }) {
  return (
    <span className="m-flx">
      <TryButton editor={editor} />
      <LaunchButton editor={editor} />
    </span>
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
  const talk = useWorkflowTalk(workspaceId, id);
  const proposal = useProposalStage()?.proposal;
  const desktop = useDesktop();
  const tools = (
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
  );
  return (
    <Studio
      hue={look.hue}
      back={<EditorBack workspaceId={workspaceId} />}
      title={detail.data?.name ?? t("common:loading")}
      actions={
        <>
          {desktop ? tools : null}
          {detail.data === undefined ? null : (
            <DeleteWorkflow
              workspaceId={workspaceId}
              id={id}
              name={detail.data.name}
            />
          )}
          <HeaderActions editor={editor} />
        </>
      }
    >
      <div className="wf-split">
        <div className="wf-work">
          {desktop ? null : tools}
          {proposal === undefined ? null : (
            <ProposalBar workspaceId={workspaceId} proposal={proposal} />
          )}
          <Surface editor={editor} look={look} proposed={proposal?.graph} />
          {proposal === undefined ? (
            <UnsavedBar
              dirty={draft.dirty}
              saving={draft.saving}
              blocked={draft.issues.length > 0}
              error={draft.error}
              onReset={draft.reset}
              onSave={draft.saveDraft}
            />
          ) : null}
          <footer className="m-ftb">
            <EditorFoot editor={editor} look={look} talk={talk} />
          </footer>
        </div>
        <WorkflowTalkPanel
          workspaceId={workspaceId}
          name={detail.data?.name ?? ""}
          members={look.members}
          talk={talk}
        />
      </div>
      <EditorSheets
        workspaceId={workspaceId}
        id={id}
        editor={editor}
        look={look}
      />
    </Studio>
  );
}
