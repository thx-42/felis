import type { Database } from "../db/database.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { NodeHandlers } from "./workflow-run.ts";
import { workflowIn } from "./workflow-store.ts";
import { runWorkflowTrial, trialTrigger } from "./workflow-trial.ts";

/** Reads a saved workflow and trials it from the same trigger a click would use. */
export function trialWorkflow(
  deps: { db: Database; handlers: NodeHandlers; now: () => Date },
  input: { workspaceId: string; workflowId: string; handle: string },
) {
  const row = workflowIn(deps.db, input.workspaceId, input.workflowId);
  return runWorkflowTrial(
    { handlers: deps.handlers, signal: new AbortController().signal },
    {
      workspaceId: row.workspaceId,
      graph: row.graph,
      trigger: trialTrigger(row.graph, input.handle, deps.now()),
      locale: workspaceLocale(deps.db, row.workspaceId),
    },
  );
}
