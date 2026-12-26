import type { AgentHeader } from "@felis/shared";
import { readWorkFile, seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { Leases } from "./leases.ts";

/**
 * The computers an agent may use, among the workspace's (D-107). A file that
 * names none, written before they could be chosen, allows them all.
 */
export function allowedComputers(
  header: Pick<AgentHeader, "computer" | "computers">,
  all: readonly string[],
): string[] {
  if (header.computer !== true) return [];
  const { computers } = header;
  return computers ? all.filter((id) => computers.includes(id)) : [...all];
}

/** The same, read from the member's agent file. */
async function computersOfAgent(
  db: Database,
  agentMemberId: string,
  workspaceId: string,
  all: readonly string[],
): Promise<string[]> {
  // A member without an agent file has nothing that narrows its choice.
  const seat = seatOf(db, agentMemberId);
  if (!seat) return [...all];
  const { header } = await readWorkFile(db, agentMemberId);
  // Its file names those of its home, never the ones it borrows (D-430).
  if (seat.away && seat.workspaceId === workspaceId) {
    return header.computer === true ? [...all] : [];
  }
  return allowedComputers(header, all);
}

/** The agent's turn on one of the computers it may use. */
export async function takeAllowed(
  db: Database,
  leases: Leases,
  input: {
    workspaceId: string;
    agentMemberId: string;
    /** Who holds the computer for it, wherever it works. */
    holder: string;
    all: readonly string[];
    /** Throws when the turn ended while the agent's file was read. */
    assertStillWanted(): void;
  },
): Promise<string> {
  const { workspaceId, agentMemberId, holder, all } = input;
  const allowed = await computersOfAgent(db, agentMemberId, workspaceId, all);
  input.assertStillWanted();
  if (allowed.length === 0) throw noneAllowed();
  // An agent allowed them all may also take one added while it waits.
  return leases.acquire(
    workspaceId,
    holder,
    allowed.length === all.length ? undefined : allowed,
  );
}

export function noneAllowed(): AppError {
  return new AppError("NO_COMPUTER", "computers:errors.noneAllowed");
}
