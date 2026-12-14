import type { ComputerState } from "@felis/shared";
import { AppError } from "../errors.ts";
import { seatsIn, updateSeat } from "./agent-seats.ts";
import { type Context, inTurn, NO_USAGE, setState } from "./context.ts";

/** What the spawner reports: a computer stopped by itself is asleep. */
export function onStates(
  context: Context,
  list: { computerId: string; state: ComputerState }[],
): void {
  for (const { computerId, state } of list) {
    if (state !== "running") {
      const now = new Date();
      for (const seat of seatsIn(context.db, computerId)) {
        context.samples.set(seat.id, NO_USAGE);
        if (seat.asleepAt === null) {
          updateSeat(context.db, seat.id, { asleepAt: now });
        }
      }
    }
    setState(context, computerId, state);
  }
}

/**
 * A request failed on a computer believed on: it may have stopped without
 * felis, which the spawner only tells when it connects. Asked for what it
 * is now, so that the next agent to need it starts it again.
 */
export function recheck(context: Context, computerId: string): Promise<void> {
  return inTurn(context, computerId, async () => {
    let state: ComputerState;
    try {
      const request = { type: "computer.inspect" as const, computerId };
      ({ state } = await context.link.request(request));
    } catch (error) {
      const absent =
        error instanceof AppError && error.code === "COMPUTER_NOT_FOUND";
      if (!absent) throw error;
      state = "absent";
    }
    onStates(context, [{ computerId, state }]);
  });
}
