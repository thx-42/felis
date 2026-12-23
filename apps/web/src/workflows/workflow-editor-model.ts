import type { Sidebar } from "@felis/shared";
import { useMemo, useState } from "react";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { hueFor } from "../kit/hash-hue.ts";
import { useMe } from "../onboarding/queries.ts";
import type { RoomOption } from "./node-forms.tsx";
import { memberForAgent, primaryAgentHandle } from "./phrase-text.ts";
import {
  useLaunchWorkflow,
  useSaveWorkflow,
  useSavingWorkflow,
  useTrialWorkflow,
  useWorkflow,
  useWorkflowRuns,
} from "./queries.ts";
import { statesOf } from "./run-cells.ts";
import { useTrialWalk } from "./use-trial-walk.ts";
import { useWorkflowDraft } from "./workflow-editor-state.ts";

export type View = "phrase" | "canvas";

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

export function useEditor(workspaceId: string, id: string) {
  const detail = useWorkflow(workspaceId, id);
  const runs = useWorkflowRuns(workspaceId, id);
  const sidebar = useSidebar(workspaceId);
  const me = useMe();
  const draft = useWorkflowDraft(workspaceId, id, detail.data);
  const launch = useLaunchWorkflow(workspaceId, id);
  const trial = useTrialWorkflow(workspaceId, id);
  const walk = useTrialWalk();
  const save = useSaveWorkflow(workspaceId, id);
  const saving = useSavingWorkflow(workspaceId, id);
  const [view, setView] = useState<View>("phrase");
  const [pickedRunId, setPickedRunId] = useState<string>();
  const [passages, setPassages] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const runList = runs.data?.runs ?? [];
  const shownRun = runList.find((run) => run.id === pickedRunId) ?? runList[0];
  const states = useMemo(
    () => (shownRun === undefined ? undefined : statesOf(shownRun)),
    [shownRun],
  );
  const runTrial = () => {
    setPickedRunId(undefined);
    walk.clear();
    trial.mutate(undefined, { onSuccess: walk.start });
  };
  return {
    detail,
    runs,
    sidebar,
    me,
    draft,
    launch,
    trial,
    walk,
    runTrial,
    save,
    saving,
    view,
    setView,
    pickedRunId,
    setPickedRunId,
    passages,
    setPassages,
    selected,
    setSelected,
    editing,
    setEditing,
    runList,
    shownRun,
    states,
  };
}

export type Editor = ReturnType<typeof useEditor>;

function useEditorLook(editor: Editor, id: string) {
  const { detail, draft, sidebar, me, save } = editor;
  const members = sidebar.data?.members ?? [];
  const agents = stillHere(members)
    .filter((member) => member.kind === "agent")
    .map((member) => member.handle);
  const { humans, rooms } = peopleOf(sidebar.data, me.data?.user.handle);
  const human = me.data?.user.handle ?? "";
  const graph = draft.graph;
  const member =
    graph === undefined
      ? undefined
      : memberForAgent(members, primaryAgentHandle(graph));
  const hue = member?.appearance?.hue ?? hueFor(member?.id ?? id);
  const editingNode =
    editor.editing === undefined || graph === undefined
      ? undefined
      : graph.nodes.find((node) => node.id === editor.editing);
  const toggleActive = (active: boolean) => {
    const data = detail.data;
    if (data === undefined) return;
    save.mutate({
      name: data.name,
      description: data.description,
      graph: data.graph,
      active,
      baseUpdatedAt: data.updatedAt,
    });
  };
  return {
    members,
    agents,
    humans,
    rooms,
    human,
    hue,
    editingNode,
    toggleActive,
  };
}

export type Look = ReturnType<typeof useEditorLook>;

export function useEditorView(editor: Editor, id: string) {
  return useEditorLook(editor, id);
}
