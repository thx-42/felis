import {
  hasRight,
  lockedTeamOf,
  managesAgent,
  type RoleRight,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { requireMember } from "../api/session.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readRoleBook } from "./role-book.ts";

/** The human's membership, if one of their roles gives this right (D-244). */
export function requireRight(
  db: Database,
  userId: string,
  workspaceId: string,
  right: RoleRight,
) {
  const found = requireMember(db, userId, workspaceId);
  if (
    found.role !== "owner" &&
    !hasRight(readRoleBook(db, workspaceId), found.id, right)
  ) {
    throw new AppError("FORBIDDEN", "api:errors.roleRightMissing");
  }
  return found;
}

/** A page of the workspace's settings: anyone reads it, changing needs the right. */
export function requireSettings(
  db: Database,
  context: { var: { userId: string }; req: { method: string } },
  workspaceId: string,
) {
  const { userId } = context.var;
  return context.req.method === "GET"
    ? requireMember(db, userId, workspaceId)
    : requireRight(db, userId, workspaceId, "workspace");
}

const lockedBy = (team: string) =>
  new AppError("TEAM_LOCKED", "api:errors.teamLocked", { params: { team } });

/** Refuses any change to an agent whose team is locked, whoever asks. */
export function assertUnlocked(
  db: Database,
  workspaceId: string,
  memberId: string,
): void {
  const team = lockedTeamOf(readRoleBook(db, workspaceId), memberId);
  if (team) throw lockedBy(team.name);
}

/** The same, for every workspace the agent sits in: its file is one. */
export function assertAgentUnlocked(db: Database, agentId: string): void {
  const seats = db
    .select({ id: member.id, workspaceId: member.workspaceId })
    .from(member)
    .where(eq(member.agentId, agentId))
    .all();
  for (const seat of seats) assertUnlocked(db, seat.workspaceId, seat.id);
}

/**
 * Whether a human may change this agent: their own personal agent, or one that
 * stands below them when a role of theirs manages agents. Never in a locked team.
 */
export function assertMayChangeAgent(
  db: Database,
  userId: string,
  agentId: string,
): void {
  const row = db.select().from(agent).where(eq(agent.id, agentId)).get();
  if (!row) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  assertAgentUnlocked(db, agentId);
  if (row.ownerUserId === userId) return;
  const actor = requireMember(db, userId, row.workspaceId);
  if (actor.role === "owner") return;
  const book = readRoleBook(db, row.workspaceId);
  const seat = db
    .select({ id: member.id, workspaceId: member.workspaceId })
    .from(member)
    .where(eq(member.agentId, agentId))
    .all()
    .find((one) => one.workspaceId === row.workspaceId);
  if (!seat || !managesAgent(book, actor.id, seat.id)) {
    throw new AppError("FORBIDDEN", "api:errors.agentNotBelow");
  }
}
