import type { ComputerAgent } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { findSeat } from "./agent-seats.ts";
import type { Computers } from "./service.ts";

function stateOf(
  computers: Computers,
  computerId: string,
  memberId: string,
  awake: boolean,
): ComputerAgent["state"] {
  if (computers.leases.heldBy(memberId) === computerId) return "working";
  if (computers.leases.waiting(memberId)) return "waiting";
  return awake ? "awake" : "asleep";
}

/** How an agent is in one computer, as humans see it. */
export function agentInComputer(
  db: Database,
  computers: Computers,
  computerId: string,
  agent: { agentId: string; memberId: string },
): ComputerAgent {
  const seat = findSeat(db, computerId, agent.memberId);
  const awake = seat !== undefined && seat.asleepAt === null;
  const state = stateOf(computers, computerId, agent.memberId, awake);
  const came = seat && seat.lastUsedAt.getTime() !== seat.asleepAt?.getTime();
  return {
    agentId: agent.agentId,
    state,
    activity: awake
      ? computers.browsing(seat.id)
        ? "browser"
        : "terminal"
      : null,
    // A seat never used was made asleep: nothing to say of when it slept.
    asleepSince: came ? (seat.asleepAt?.getTime() ?? null) : null,
    takenOver: seat !== undefined && computers.takenOver(seat.id),
  };
}
