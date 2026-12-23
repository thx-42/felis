import type { WorkflowGraph, WorkflowNode } from "@felis/shared";
import { ChangeAsk } from "./change-ask.tsx";
import { updateNode } from "./graph-edit.ts";
import { primaryAgentHandle } from "./phrase-text.ts";
import { TimeRail } from "./time-rail.tsx";
import type { Editor, Look } from "./workflow-editor-model.ts";

function scheduleOf(graph: WorkflowGraph | undefined) {
  return graph?.nodes.find(
    (node): node is Extract<WorkflowNode, { type: "schedule" }> =>
      node.type === "schedule",
  );
}

export function EditorFoot({
  id,
  editor,
  look,
}: {
  id: string;
  editor: Editor;
  look: Look;
}) {
  const { detail, draft } = editor;
  const graph = draft.graph;
  const schedule = scheduleOf(graph);
  const handle = graph === undefined ? undefined : primaryAgentHandle(graph);
  const askMember = look.members.find(
    (member) => member.kind === "agent" && member.handle === handle,
  );
  return (
    <>
      <TimeRail
        runs={editor.runList}
        selectedRunId={editor.shownRun?.id}
        onSelect={editor.setPickedRunId}
        onLatest={() => editor.setPickedRunId(undefined)}
        schedule={
          schedule === undefined || graph === undefined
            ? undefined
            : {
                cron: schedule.config.cron,
                onChange: (cron) =>
                  draft.changeGraph(
                    updateNode(graph, schedule.id, { config: { cron } }),
                  ),
              }
        }
      />
      {detail.data === undefined ? null : (
        <ChangeAsk
          workflow={{ id, name: detail.data.name }}
          agentId={askMember?.agentId}
        />
      )}
    </>
  );
}
