import { and, eq } from "drizzle-orm";
import { seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  computer,
  member,
  representative,
  representativePlace,
} from "../db/schema.ts";
import { forThemOf } from "../roles/requester-of.ts";

/**
 * Whether a representative works on the computers of the workspace it is in,
 * rather than on its own (D-430): its owner turned it on, lets it use its tools
 * there, has it follow that workspace, and may themselves have agents use its
 * computers. Without any computer there, it keeps its own.
 */
export function borrowsHere(db: Database, memberId: string): boolean {
  const seat = seatOf(db, memberId);
  if (!seat?.ownerUserId || !seat.away || !seat.works) return false;
  const { workspaceId, ownerUserId } = seat;
  const chosen = db
    .select({ on: representative.computers, ownerMemberId: member.id })
    .from(representative)
    .innerJoin(
      representativePlace,
      and(
        eq(representativePlace.userId, representative.userId),
        eq(representativePlace.workspaceId, workspaceId),
      ),
    )
    .innerJoin(
      member,
      and(eq(member.userId, ownerUserId), eq(member.workspaceId, workspaceId)),
    )
    .where(
      and(
        eq(representative.userId, ownerUserId),
        eq(representative.agentId, seat.agentId),
      ),
    )
    .get();
  if (!chosen?.on) return false;
  const there = db
    .select({ id: computer.id })
    .from(computer)
    .where(eq(computer.workspaceId, workspaceId))
    .limit(1)
    .get();
  if (!there) return false;
  const may = forThemOf(db, workspaceId, chosen.ownerMemberId);
  // A role that wants a yes each time gives no computer of its own accord.
  return may === "owner" || may.computer === "y";
}

/** This person's agents working on a workspace's own computers. */
export function borrowersOf(db: Database, userId: string) {
  return db
    .select({
      agentId: agent.id,
      memberId: member.id,
      workspaceId: member.workspaceId,
    })
    .from(representative)
    .innerJoin(agent, eq(agent.id, representative.agentId))
    .innerJoin(member, eq(member.agentId, agent.id))
    .where(eq(representative.userId, userId))
    .all()
    .filter((one) => borrowsHere(db, one.memberId));
}
