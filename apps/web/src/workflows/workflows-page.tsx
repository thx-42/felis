import { WorkflowEditor } from "./workflow-editor.tsx";
import { WorkflowsList } from "./workflows-list.tsx";

/** The automations of a space: their list, or one opened on the whole window. */
export function WorkflowsPage({
  workspaceId,
  id,
}: {
  workspaceId: string;
  id: string | undefined;
}) {
  return id === undefined ? (
    <WorkflowsList workspaceId={workspaceId} />
  ) : (
    <WorkflowEditor key={id} workspaceId={workspaceId} id={id} />
  );
}
