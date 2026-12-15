import type { WorkflowDetail, WorkflowGraph } from "@felis/shared";
import { useEffect, useMemo, useState } from "react";
import { errorText } from "../settings/errors.ts";
import { graphIssues } from "./graph-edit.ts";
import { useSaveWorkflow, useSavingWorkflow } from "./queries.ts";

type Draft = { id: string; baseUpdatedAt: string; graph: WorkflowGraph };

const nextDraft = (
  current: Draft | undefined,
  workflow: WorkflowDetail,
  graph: WorkflowGraph,
): Draft => ({
  id: workflow.id,
  baseUpdatedAt:
    current?.id === workflow.id ? current.baseUpdatedAt : workflow.updatedAt,
  graph,
});

const savePayload = (
  workflow: WorkflowDetail,
  draft: Draft | undefined,
  graph: WorkflowGraph,
) => ({
  name: workflow.name,
  description: workflow.description,
  graph,
  active: workflow.active,
  baseUpdatedAt:
    draft?.id === workflow.id ? draft.baseUpdatedAt : workflow.updatedAt,
});

/**
 * The graph being edited: the saved one until the first change, then a local
 * draft that `reset` drops and `saveDraft` writes through the workflow mutation.
 */
export function useWorkflowDraft(
  workspaceId: string,
  selectedId: string | undefined,
  workflow: WorkflowDetail | undefined,
) {
  const save = useSaveWorkflow(workspaceId, selectedId ?? "");
  const saving = useSavingWorkflow(workspaceId, selectedId ?? "");
  const [draft, setDraft] = useState<Draft>();
  const workflowId = workflow?.id;
  useEffect(() => {
    setDraft((current) =>
      current !== undefined && current.id !== workflowId ? undefined : current,
    );
  }, [workflowId]);

  const loaded = workflow?.graph;
  const graph =
    workflow !== undefined && draft?.id === workflow.id ? draft.graph : loaded;
  const dirty =
    loaded !== undefined &&
    graph !== undefined &&
    JSON.stringify(graph) !== JSON.stringify(loaded);
  const issues = useMemo(
    () => (graph === undefined ? [] : graphIssues(graph)),
    [graph],
  );
  const changeGraph = (next: WorkflowGraph) => {
    if (workflow !== undefined) {
      setDraft((current) => nextDraft(current, workflow, next));
    }
  };
  const reset = () => {
    save.reset();
    setDraft(undefined);
  };
  const saveDraft = () => {
    if (workflow === undefined || graph === undefined) return;
    save.mutate(savePayload(workflow, draft, graph), {
      onSuccess: () =>
        setDraft((current) => (current?.graph === graph ? undefined : current)),
    });
  };
  return {
    graph,
    dirty,
    issues,
    changeGraph,
    reset,
    saveDraft,
    saving,
    error: save.isError ? errorText(save.error) : undefined,
  };
}
