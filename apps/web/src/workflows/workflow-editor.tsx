import { ProposalStage } from "./proposal-stage.tsx";
import { useEditor, useEditorView } from "./workflow-editor-model.ts";
import { EditorChrome } from "./workflow-editor-parts.tsx";

/** One automation: its phrase or its canvas, its saves, runs and settings. */
export function WorkflowEditor({
  workspaceId,
  id,
}: {
  workspaceId: string;
  id: string;
}) {
  const editor = useEditor(workspaceId, id);
  const look = useEditorView(editor, id);
  return (
    <ProposalStage workflowId={id}>
      <EditorChrome
        workspaceId={workspaceId}
        id={id}
        editor={editor}
        look={look}
      />
    </ProposalStage>
  );
}
