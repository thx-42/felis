import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, computer, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";

export function computerIds(db: Database, workspaceId: string): string[] {
  return db
    .select({ id: computer.id })
    .from(computer)
    .where(eq(computer.workspaceId, workspaceId))
    .orderBy(asc(computer.createdAt), asc(computer.id))
    .all()
    .map((row) => row.id);
}

/**
 * Where an agent's computers are, and the member that holds one for it: its
 * home's, wherever a personal agent works (D-229). It thus has one computer at
 * a time, in all its workspaces together.
 */
export function computerSeat(
  db: Database,
  agentMemberId: string,
): { workspaceId: string; holder: string } {
  const here = db
    .select({
      workspaceId: member.workspaceId,
      agentId: member.agentId,
      home: agent.workspaceId,
    })
    .from(member)
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, agentMemberId))
    .get();
  if (!here) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  const { workspaceId, agentId, home } = here;
  if (!agentId || !home || home === workspaceId) {
    return { workspaceId, holder: agentMemberId };
  }
  const atHome = db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.agentId, agentId), eq(member.workspaceId, home)))
    .get();
  if (!atHome) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  return { workspaceId: home, holder: atHome.id };
}

/** The agent's members, one per workspace it is in. */
export function seatsOf(db: Database, agentMemberId: string): string[] {
  const self = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, agentMemberId))
    .get();
  if (!self?.agentId) return [agentMemberId];
  return db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.agentId, self.agentId))
    .all()
    .map((row) => row.id);
}

/** Adds a computer to the workspace. */
export function addComputer(
  db: Database,
  workspaceId: string,
  name: string | null = null,
): string {
  const id = newId();
  const now = new Date();
  db.insert(computer)
    .values({ id, workspaceId, name, lastUsedAt: now, createdAt: now })
    .run();
  return id;
}

/** Used just now: the delay before it stops starts over. */
export function touchComputer(db: Database, computerId: string): void {
  db.update(computer)
    .set({ lastUsedAt: new Date() })
    .where(eq(computer.id, computerId))
    .run();
}
