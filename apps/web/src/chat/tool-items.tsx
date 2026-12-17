import {
  artifactPublishTools,
  type Run,
  type SidebarMember,
  type ToolCall,
} from "@felis/shared";
import type { ReactNode } from "react";
import { ArtifactCallCard } from "../artifacts/artifact-card.tsx";
import { MessageFrame } from "./message-frame.tsx";
import { ToolLine } from "./tool-line.tsx";

export type ThreadItem = {
  at: string;
  key: string;
  /** The turn it belongs to; a human's message has none. */
  runId: string | null;
  /** Who it is from, as a member id. */
  author: string | undefined;
  /** A line of one tool call. */
  line?: boolean;
  /**
   * `continued` when the same turn is just above, `afterLine` when what is
   * just above is one of its tool lines.
   */
  render: (continued: boolean, afterLine: boolean) => ReactNode;
};

/** One tool call of a turn, as a line under its agent. */
function toolItem(
  call: ToolCall,
  runsById: Map<string, Run>,
  membersById: Map<string, SidebarMember>,
  steps: readonly ToolCall[],
): ThreadItem {
  const run = runsById.get(call.runId);
  const member = run && membersById.get(run.agentMemberId);
  return {
    at: call.startedAt,
    key: `tool-${call.id}`,
    runId: call.runId,
    author: run?.agentMemberId,
    line: true,
    render: (continued, afterLine) => (
      <MessageFrame
        member={member}
        run={run}
        at={call.startedAt}
        continued={continued}
        tight={afterLine}
      >
        {artifactPublishTools.includes(call.toolName) ? (
          <ArtifactCallCard call={call} />
        ) : (
          <ToolLine call={call} steps={steps} from={run?.agentMemberId} />
        )}
      </MessageFrame>
    ),
  };
}

/**
 * Entering creation mode only hands the agent its rules: nothing to show,
 * unless it failed (D-281).
 */
const shown = (call: ToolCall) =>
  call.toolName !== "begin_artifact" || call.status === "error";

/** A thread's lines: a sub-agent's calls show inside its delegation's. */
export function toolItems(
  toolCalls: readonly ToolCall[],
  runsById: Map<string, Run>,
  membersById: Map<string, SidebarMember>,
): ThreadItem[] {
  return toolCalls
    .filter((call) => call.parentId === undefined && shown(call))
    .map((call) => {
      const steps = toolCalls.filter((step) => step.parentId === call.id);
      return toolItem(call, runsById, membersById, steps);
    });
}
