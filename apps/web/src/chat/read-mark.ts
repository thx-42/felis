import type { ThreadState } from "@felis/shared";

/**
 * An agent finished a turn on one's last message and had nothing to add: said,
 * so that the silence does not pass for a message lost.
 */
export function readWithoutReply(
  state: Pick<ThreadState, "messages" | "runs" | "selfMemberId">,
): boolean {
  const last = state.messages.at(-1);
  const run = state.runs.at(-1);
  return (
    last !== undefined &&
    run?.status === "done" &&
    last.authorMemberId === state.selfMemberId &&
    run.startedAt >= last.createdAt
  );
}
