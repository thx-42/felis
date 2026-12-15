import type { Card, ThreadState } from "@felis/shared";

/** The card of an agent handing its computer to a human. */
export type HandoverCard = Extract<Card, { kind: "handover" }>;

/** A hand-over still open, with the member who posted it. */
export type OpenHandover = {
  card: HandoverCard;
  messageId: string;
};

/** Only the latest message can still be waiting for an answer. */
export function openChoices(state: ThreadState) {
  const card = state.messages.at(-1)?.card;
  return card?.kind === "choices" && !card.dismissed ? card : undefined;
}

/** The agent left its computer to a human and waits for the answer. */
export function openHandover(state: ThreadState): OpenHandover | undefined {
  const message = state.messages.at(-1);
  if (message === undefined) return undefined;
  const card = message.card;
  if (card?.kind !== "handover" || card.dismissed) return undefined;
  return { card, messageId: message.id };
}

/** A question waits: a card to tick, a hand-over, or a run that asked in words. */
export function asking(state: ThreadState): boolean {
  if (openChoices(state) || openHandover(state)) return true;
  const waiting = state.runs.some((run) => run.status === "waiting");
  return waiting && !state.toolCalls.some((call) => call.status === "pending");
}
