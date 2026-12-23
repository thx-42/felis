import type { HandoverOutcome, ThreadState } from "@felis/shared";
import { useCallback, useMemo, useRef } from "react";
import type { CardActions } from "./message-list.tsx";
import { openHandover } from "./open-cards.ts";

/**
 * The same function at each render, which does what the last one does: the
 * messages already shown are not drawn again at each word written.
 */
export function useStable<Args extends unknown[], Result>(
  action: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(action);
  latest.current = action;
  return useCallback((...args: Args) => latest.current(...args), []);
}

/** What a card may do; the hand-over still open answers from its message. */
export function useCardActions(
  state: ThreadState | undefined,
  base: CardActions,
  onAnswer: (outcome: HandoverOutcome) => Promise<void>,
): CardActions {
  const { workspaceId } = base;
  const onApplied = useStable(base.onApplied);
  const answer = useStable(onAnswer);
  const messageId = state && openHandover(state)?.messageId;
  return useMemo(
    () => ({
      onApplied,
      workspaceId,
      ...(messageId !== undefined && { handover: { messageId, answer } }),
    }),
    [onApplied, workspaceId, messageId, answer],
  );
}
