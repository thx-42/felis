import type { WorkflowDetail, WorkflowGraph } from "@felis/shared";
import { useEffect, useMemo, useState } from "react";
import { errorText } from "../settings/errors.ts";
import { graphIssues } from "./graph-edit.ts";
import { useSaveWorkflow, useSavingWorkflow } from "./queries.ts";

type Draft = { id: string; graph: WorkflowGraph };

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

  // Another workflow starts from its saved graph, never from the last draft.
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

  function changeGraph(next: WorkflowGraph): void {
    if (workflow === undefined) return;
    setDraft({ id: workflow.id, graph: next });
  }

  function reset(): void {
    save.reset();
    setDraft(undefined);
  }

  function saveDraft(): void {
    if (workflow === undefined || graph === undefined) return;
    save.mutate(
      {
        name: workflow.name,
        description: workflow.description,
        graph,
        active: workflow.active,
        baseUpdatedAt: workflow.updatedAt,
      },
      {
        // Once saved, the server's copy is the truth again: a draft kept here
        // would look unsaved, and overwrite what changes elsewhere.
        onSuccess: () =>
          setDraft((current) =>
            current?.graph === graph ? undefined : current,
          ),
      },
    );
  }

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
