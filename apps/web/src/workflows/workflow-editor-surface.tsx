import type { SidebarMember, WorkflowGraph } from "@felis/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import type { StepState } from "./flow-model.ts";
import { IssueBanner } from "./issue-banner.tsx";
import type { RoomOption } from "./node-forms.tsx";
import { trialFinding } from "./trial-finding.ts";
import { WorkflowCanvas } from "./workflow-canvas.tsx";
import type { Editor, Look, View } from "./workflow-editor-model.ts";
import { WorkflowPhrase } from "./workflow-phrase.tsx";

function PhraseSurface({
  graph,
  members,
  states,
  onChange,
  onEditNode,
  selectedNodeId,
  say,
  note,
}: {
  graph: WorkflowGraph;
  members: readonly SidebarMember[];
  states: Record<string, StepState> | undefined;
  onChange: (graph: WorkflowGraph) => void;
  onEditNode: (id: string) => void;
  selectedNodeId: string | undefined;
  say: string | undefined;
  note: string | undefined;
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
      {note === undefined ? null : (
        <p role="status" className="wf-trial-note">
          {note}
        </p>
      )}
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

function trialSay(
  editor: Editor,
  t: TFunction<"workflows">,
): string | undefined {
  if (editor.pickedRunId !== undefined) return undefined;
  const step = editor.walk.step;
  return step === undefined ? undefined : trialFinding(step, t);
}

function trialNote(
  editor: Editor,
  t: TFunction<"workflows">,
): string | undefined {
  if (editor.trial.isPending) return t("trial.running");
  if (editor.trial.isError) return errorText(editor.trial.error);
  return editor.walk.result === undefined ? undefined : t("trial.nothingSent");
}

/** The automation as an agent would make it, only to look at. */
function Proposed({
  graph,
  view,
  look,
}: {
  graph: WorkflowGraph;
  view: View;
  look: Look;
}) {
  if (view === "canvas") {
    return (
      <div className="m-sce wf-canvas-sce">
        <WorkflowCanvas graph={graph} className="min-h-0 flex-1" />
      </div>
    );
  }
  return (
    <div className="m-sce m-cw wf-phrase-sce" inert>
      <WorkflowPhrase
        graph={graph}
        members={look.members}
        states={undefined}
        onChange={() => undefined}
        onEditNode={() => undefined}
        selectedNodeId={undefined}
        say={undefined}
      />
    </div>
  );
}

export function Surface({
  editor,
  look,
  proposed,
}: {
  editor: Editor;
  look: Look;
  /** What an agent would change it into, shown until one decides. */
  proposed: WorkflowGraph | undefined;
}) {
  const { t } = useTranslation(["workflows", "common"]);
  const { t: wfT } = useTranslation("workflows");
  const { detail, draft, view, states } = editor;
  if (proposed !== undefined) {
    return <Proposed graph={proposed} view={view} look={look} />;
  }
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
  const lit = editor.pickedRunId === undefined ? editor.walk.states : states;
  const say =
    editor.pickedRunId !== undefined && editor.shownRun !== undefined
      ? t(`phrase.run.${editor.shownRun.status}`)
      : trialSay(editor, wfT);
  return (
    <>
      <IssueBanner issues={draft.issues} />
      {view === "phrase" ? (
        <PhraseSurface
          graph={draft.graph}
          members={look.members}
          states={lit}
          onChange={draft.changeGraph}
          onEditNode={(nodeId) => {
            editor.setSelected(nodeId);
            editor.setEditing(nodeId);
          }}
          selectedNodeId={editor.selected}
          say={say}
          note={trialNote(editor, wfT)}
        />
      ) : (
        <CanvasSurface
          graph={draft.graph}
          states={
            editor.pickedRunId === undefined
              ? (editor.walk.states ?? states)
              : states
          }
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
