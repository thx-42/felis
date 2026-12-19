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
  /** When it was written, for the items whose `at` only says where they sort. */
  time?: string;
  key: string;
  /** Who it is from, as a member id. */
  author: string | undefined;
  /** `continued` when the same author is just above. */
  render: (continued: boolean) => ReactNode;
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
    author: run?.agentMemberId,
    render: (continued) => (
      <MessageFrame
        member={member}
        run={run}
        at={call.startedAt}
        continued={continued}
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
