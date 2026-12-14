import { findSeat, updateSeat } from "./agent-seats.ts";
import type { Context } from "./context.ts";
import { sleepIfIdle } from "./power.ts";
import { running } from "./rows.ts";
import { sampleUsage } from "./usage.ts";

/** Frees the agent's place once it has no run going and no action left. */
export function releaseIfIdle(context: Context, agentMemberId: string): void {
  if (running(context.db, agentMemberId)) return;
  if ((context.inFlight.get(agentMemberId) ?? 0) > 0) return;
  const computerId = context.leases.heldBy(agentMemberId);
  if (computerId === undefined) return;
  // The delay before it sleeps starts now, not at its last action.
  const seat = findSeat(context.db, computerId, agentMemberId);
  if (seat) updateSeat(context.db, seat.id, { lastUsedAt: new Date() });
  context.leases.release(agentMemberId);
}

/** Frees the places no longer needed, records usage, puts the idle to sleep. */
export async function sweep(context: Context, now: number): Promise<void> {
  const grace = context.graceMs ?? 10_000;
  for (const held of context.leases.holders()) {
    const last = context.lastAction.get(held.agentMemberId) ?? 0;
    if (now - last >= grace) releaseIfIdle(context, held.agentMemberId);
  }
  const on = [...context.states]
    .filter(([, state]) => state === "running")
    .map(([computerId]) => computerId);
  await sampleUsage(context, on, now);
  for (const computerId of on) {
    // Found stopped meanwhile: everyone there is asleep already.
    if (context.states.get(computerId) !== "running") continue;
    try {
      await sleepIfIdle(context, computerId, now);
    } catch (error) {
      context.logger?.warn(
        { err: error, computerId },
        "Idle agents or computer not put to sleep",
      );
    }
  }
}
