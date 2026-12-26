import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, computer, member, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { borrowsHere } from "./borrowed.ts";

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
 * a time, in all its workspaces together; a representative may instead work on
 * those of the workspace it is in (D-430).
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
  if (
    !agentId ||
    !home ||
    home === workspaceId ||
    borrowsHere(db, agentMemberId)
  ) {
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

/** The agent's members that work on the same computers as this one. */
function seatsOf(db: Database, agentMemberId: string): string[] {
  const self = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, agentMemberId))
    .get();
  if (!self?.agentId) return [agentMemberId];
  const { holder } = computerSeat(db, agentMemberId);
  return db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.agentId, self.agentId))
    .all()
    .map((row) => row.id)
    .filter((id) => computerSeat(db, id).holder === holder);
}

/** Adds a computer to the workspace; it stays asleep until an agent comes. */
export function addComputer(
  db: Database,
  workspaceId: string,
  settings: Partial<
    Pick<
      typeof computer.$inferInsert,
      "name" | "memoryMb" | "sleepAfterMinutes" | "localNetwork"
    >
  > = {},
): string {
  const id = newId();
  const now = new Date();
  db.insert(computer)
    .values({
      ...settings,
      id,
      workspaceId,
      asleepAt: now,
      seatsPending: false,
      createdAt: now,
    })
    .run();
  return id;
}

function hasRun(
  db: Database,
  agentMemberId: string,
  status: "running" | "waiting",
): boolean {
  const found = db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        inArray(run.agentMemberId, seatsOf(db, agentMemberId)),
        eq(run.status, status),
      ),
    )
    .limit(1)
    .get();
  return found !== undefined;
}

/** The agent has a run going wherever it uses this computer: it stays its own. */
export const running = (db: Database, agentMemberId: string) =>
  hasRun(db, agentMemberId, "running");

/** It asked a human something, such as to sign in on its screen. */
export const awaitsHuman = (db: Database, agentMemberId: string) =>
  hasRun(db, agentMemberId, "waiting");
