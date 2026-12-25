import type { WorkflowGraph, WorkflowNode } from "@felis/shared";
import { stillHere } from "../app-views/present.ts";
import { ChangeAsk } from "./change-ask.tsx";
import { updateNode } from "./graph-edit.ts";
import { primaryAgentHandle } from "./phrase-text.ts";
import { TimeRail } from "./time-rail.tsx";
import type { WorkflowTalk } from "./use-workflow-talk.ts";
import type { Editor, Look } from "./workflow-editor-model.ts";

function scheduleOf(graph: WorkflowGraph | undefined) {
  return graph?.nodes.find(
    (node): node is Extract<WorkflowNode, { type: "schedule" }> =>
      node.type === "schedule",
  );
}

export function EditorFoot({
  editor,
  look,
  talk,
}: {
  editor: Editor;
  look: Look;
  talk: WorkflowTalk;
}) {
  const { detail, draft } = editor;
  const graph = draft.graph;
  const schedule = scheduleOf(graph);
  const handle = graph === undefined ? undefined : primaryAgentHandle(graph);
  // The main agent when it has a seat here, else the one that works in it.
  const agents = stillHere(look.members).filter(({ kind }) => kind === "agent");
  const recipient =
    agents.find(({ agentId }) => agentId === talk.mainId) ??
    agents.find((member) => member.handle === handle) ??
    agents[0];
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
      {detail.data === undefined || talk.open ? null : (
        <ChangeAsk talk={talk} recipient={recipient} />
      )}
    </>
  );
}
