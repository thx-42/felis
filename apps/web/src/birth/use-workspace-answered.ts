import type { ThreadState, WorkspaceCard } from "@felis/shared";
import { useEffect, useRef } from "react";

function workspaceCard(
  state: ThreadState | undefined,
): WorkspaceCard | undefined {
  const message = state?.messages.findLast(
    (entry) => entry.card?.kind === "workspace",
  );
  return message?.card?.kind === "workspace" ? message.card : undefined;
}

/** Whether the agent already offered a workspace in the thread. */
export function hasWorkspaceCard(state: ThreadState | undefined): boolean {
  return workspaceCard(state) !== undefined;
}

/** Calls onAnswered once the workspace card offered in the thread has an outcome. */
export function useWorkspaceAnswered(
  state: ThreadState | undefined,
  onAnswered: () => void,
): void {
  const answered = workspaceCard(state)?.outcome !== undefined;
  const fired = useRef(false);
  useEffect(() => {
    if (!answered || fired.current) return;
    fired.current = true;
    onAnswered();
  }, [answered, onAnswered]);
}
