import type {
  Sidebar,
  WorkflowGraph,
  WorkflowRunView,
  WorkflowSummary,
} from "@felis/shared";
import { z } from "@felis/shared";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { useMe } from "../onboarding/queries.ts";
import { errorText } from "../settings/errors.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import type { StepState } from "./flow-model.ts";
import type { GraphIssue } from "./graph-edit.ts";
import { NoWorkflow } from "./new-workflow.tsx";
import type { RoomOption } from "./node-forms.tsx";
import { useWorkflow, useWorkflowRuns, useWorkflows } from "./queries.ts";
import { statesOf } from "./run-cells.ts";
import { RunsPanel } from "./runs-panel.tsx";
import { WorkflowBar } from "./workflow-bar.tsx";
import { WorkflowCanvas } from "./workflow-canvas.tsx";
import { useWorkflowDraft } from "./workflow-editor-state.ts";

/** `id`: the open workflow; the first of the list when absent. */
export const workflowsSearchSchema = z.object({
  id: z.string().optional().catch(undefined),
});

type DetailQuery = ReturnType<typeof useWorkflow>;
type DraftState = ReturnType<typeof useWorkflowDraft>;
type LastRun = Pick<WorkflowRunView, "startedAt" | "status">;

function Centered({
  children,
  role,
  danger,
}: {
  children: string;
  role?: "alert";
  danger?: boolean;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-6 text-center text-sm">
      <p role={role} className={danger ? "text-danger" : "text-ink-3"}>
        {children}
      </p>
    </div>
  );
}

function IssueBanner({ issues }: { issues: readonly GraphIssue[] }) {
  const { t } = useTranslation("workflows");
  const first = issues[0];
  if (first === undefined) return null;
  return (
    <div
      role="status"
      className="flex-none border-b border-warn bg-warn/10 px-3 py-1 text-xs text-warn"
    >
      {/* The key varies with the rule, and its values come with it. */}
      {(t as (key: string, values: Record<string, string>) => string)(
        `issues.${first.key}`,
        first.values,
      )}
      {issues.length > 1 ? (
        <span className="ml-2 font-semibold">
          {t("issues.more", { count: issues.length - 1 })}
        </span>
      ) : null}
    </div>
  );
}

function CanvasArea({
  detail,
  graph,
  states,
  onChange,
  agents,
  human,
  humans,
  rooms,
}: {
  detail: DetailQuery;
  graph: WorkflowGraph | undefined;
  states: Record<string, StepState> | undefined;
  onChange: (graph: WorkflowGraph) => void;
  agents: readonly string[];
  human: string;
  humans: readonly string[];
  rooms: readonly RoomOption[];
}) {
  const { t } = useTranslation(["workflows", "common"]);
  if (detail.data === undefined) {
    return (
      <Centered {...(detail.isError ? { role: "alert", danger: true } : {})}>
        {detail.isError ? errorText(detail.error) : t("common:loading")}
      </Centered>
    );
  }
  return (
    <WorkflowCanvas
      graph={graph ?? detail.data.graph}
      {...(states === undefined ? {} : { states })}
      onChange={onChange}
      agents={agents}
      human={human}
      humans={humans}
      rooms={rooms}
      className="min-h-0 flex-1"
    />
  );
}

function EditorCanvas({
  detail,
  graph,
  states,
  onChange,
  agents,
  human,
  humans,
  rooms,
  runs,
  shownRun,
  runsOpen,
  onSelectRun,
  onCloseRuns,
}: {
  detail: DetailQuery;
  graph: WorkflowGraph | undefined;
  states: Record<string, StepState> | undefined;
  onChange: (graph: WorkflowGraph) => void;
  agents: readonly string[];
  human: string;
  humans: readonly string[];
  rooms: readonly RoomOption[];
  runs: readonly WorkflowRunView[];
  shownRun: WorkflowRunView | undefined;
  runsOpen: boolean;
  onSelectRun: (id: string) => void;
  onCloseRuns: () => void;
}) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <CanvasArea
        detail={detail}
        graph={graph}
        states={states}
        onChange={onChange}
        agents={agents}
        human={human}
        humans={humans}
        rooms={rooms}
      />
      {runsOpen && graph !== undefined ? (
        <RunsPanel
          graph={graph}
          runs={runs}
          selectedRunId={shownRun?.id}
          onSelect={onSelectRun}
          onClose={onCloseRuns}
        />
      ) : null}
    </div>
  );
}

type EditorProps = {
  workspaceId: string;
  summaries: readonly WorkflowSummary[];
  selectedId: string;
  detail: DetailQuery;
  lastRun: LastRun | null | undefined;
  draft: DraftState;
  runs: readonly WorkflowRunView[];
  shownRun: WorkflowRunView | undefined;
  states: Record<string, StepState> | undefined;
  runsOpen: boolean;
  onToggleRuns: () => void;
  onSelectRun: (id: string) => void;
  onCloseRuns: () => void;
  agents: readonly string[];
  human: string;
  humans: readonly string[];
  rooms: readonly RoomOption[];
};

function WorkflowEditor(props: EditorProps) {
  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <WorkflowBar
        workspaceId={props.workspaceId}
        workflows={props.summaries}
        selectedId={props.selectedId}
        workflow={props.detail.data}
        lastRun={props.lastRun}
        runsOpen={props.runsOpen}
        onToggleRuns={props.onToggleRuns}
      />
      <IssueBanner issues={props.draft.issues} />
      <EditorCanvas
        key={props.selectedId}
        detail={props.detail}
        graph={props.draft.graph}
        states={props.states}
        onChange={props.draft.changeGraph}
        agents={props.agents}
        human={props.human}
        humans={props.humans}
        rooms={props.rooms}
        runs={props.runs}
        shownRun={props.shownRun}
        runsOpen={props.runsOpen}
        onSelectRun={props.onSelectRun}
        onCloseRuns={props.onCloseRuns}
      />
      <UnsavedBar
        dirty={props.draft.dirty}
        saving={props.draft.saving}
        blocked={props.draft.issues.length > 0}
        error={props.draft.error}
        onReset={props.draft.reset}
        onSave={props.draft.saveDraft}
      />
    </section>
  );
}

/** The current human first, then the workspace's others, and its rooms. */
function peopleOf(
  sidebar: Sidebar | undefined,
  me: string | undefined,
): { humans: string[]; rooms: RoomOption[] } {
  const humans = [
    ...new Set(
      [
        ...(me === undefined ? [] : [me]),
        ...(sidebar?.members ?? [])
          .filter((member) => member.kind === "human")
          .map((member) => member.handle),
      ].filter((handle) => handle !== ""),
    ),
  ];
  const rooms = (sidebar?.rooms ?? []).map((room) => ({
    id: room.id,
    name: room.name ?? room.id,
  }));
  return { humans, rooms };
}

/** The workspace's workflows: read, edit, launch and switch on or off. */
export function WorkflowsPage({
  workspaceId,
  id,
}: {
  workspaceId: string;
  id: string | undefined;
}) {
  const { t } = useTranslation(["workflows", "common"]);
  const list = useWorkflows(workspaceId);
  const summaries = list.data?.workflows ?? [];
  const selectedId = id ?? summaries[0]?.id;
  const detail = useWorkflow(workspaceId, selectedId);
  const runs = useWorkflowRuns(workspaceId, selectedId);
  const sidebar = useSidebar(workspaceId);
  const me = useMe();
  const draft = useWorkflowDraft(workspaceId, selectedId, detail.data);
  const [runsOpen, setRunsOpen] = useState(false);
  const [pickedRunId, setPickedRunId] = useState<string>();
  const runList = runs.data?.runs ?? [];
  const shownRun = runList.find((run) => run.id === pickedRunId) ?? runList[0];
  const states = useMemo(
    () => (shownRun === undefined ? undefined : statesOf(shownRun)),
    [shownRun],
  );

  if (list.isPending) return <Centered>{t("common:loading")}</Centered>;
  if (list.isError) {
    return (
      <Centered role="alert" danger>
        {errorText(list.error)}
      </Centered>
    );
  }
  if (selectedId === undefined) return <NoWorkflow workspaceId={workspaceId} />;

  const summary = summaries.find((entry) => entry.id === selectedId);
  const agents = stillHere(sidebar.data?.members ?? [])
    .filter((member) => member.kind === "agent")
    .map((member) => member.handle);
  const currentHuman = me.data?.user.handle ?? "";
  const { humans, rooms } = peopleOf(sidebar.data, me.data?.user.handle);

  return (
    <WorkflowEditor
      workspaceId={workspaceId}
      summaries={summaries}
      selectedId={selectedId}
      detail={detail}
      lastRun={runList[0] ?? summary?.lastRun}
      draft={draft}
      runs={runList}
      shownRun={shownRun}
      states={states}
      runsOpen={runsOpen}
      onToggleRuns={() => setRunsOpen((open) => !open)}
      onSelectRun={setPickedRunId}
      onCloseRuns={() => setRunsOpen(false)}
      agents={agents}
      human={currentHuman}
      humans={humans}
      rooms={rooms}
    />
  );
}
