import type { AgentFile } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, member, run } from "../db/schema.ts";
import { isOwnPrivateThread, readWorkFile, visitorHeader } from "./seat.ts";

/** The human a personal agent belongs to; null for a workspace agent. */
export function ownerOfAgent(db: Database, agentId: string): string | null {
  return (
    db
      .select({ owner: agent.ownerUserId })
      .from(agent)
      .where(eq(agent.id, agentId))
      .get()?.owner ?? null
  );
}

export function ownerOfMember(db: Database, memberId: string): string | null {
  const row = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, memberId))
    .get();
  return row?.agentId ? ownerOfAgent(db, row.agentId) : null;
}

/**
 * A workspace agent never edits or retires a personal agent unasked: the
 * owner must say yes first. A personal agent may act on a workspace's.
 */
export function needsOwnerApproval(
  db: Database,
  input: { actorMemberId: string; targetAgentId: string },
): boolean {
  return (
    ownerOfAgent(db, input.targetAgentId) !== null &&
    ownerOfMember(db, input.actorMemberId) === null
  );
}

/** The human a run works for: who spoke last, or who a peer passed on; none if nobody. */
export function requesterOf(db: Database, runId: string): string | null {
  return (
    db
      .select({ who: run.requesterUserId })
      .from(run)
      .where(eq(run.id, runId))
      .get()?.who ?? null
  );
}

type RunOf = { runId: string; threadId: string; agentMemberId: string };

/**
 * Whether a run of a personal agent works for its owner. For anyone else it is
 * a stranger's run: no vault, no power zone, whoever relayed the request.
 * A run nobody asked for counts as the owner's only in the agent's own private
 * conversation. A workspace agent has no owner to serve.
 */
export function actsForOwner(db: Database, job: RunOf): boolean {
  const owner = ownerOfMember(db, job.agentMemberId);
  if (owner === null) return true;
  const requester = requesterOf(db, job.runId);
  if (requester === null) return isOwnPrivateThread(db, job.threadId);
  return requester === owner;
}

/**
 * Whether this human may direct a run: approve its actions, answer it, or
 * write to it while it works. One that has its owner's powers is theirs alone.
 */
export function maySteer(
  db: Database,
  runId: string,
  userId: string | null,
): boolean {
  const row = db
    .select({ owner: agent.ownerUserId, requester: run.requesterUserId })
    .from(run)
    .innerJoin(member, eq(member.id, run.agentMemberId))
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(run.id, runId))
    .get();
  if (!row?.owner || row.requester !== row.owner) return true;
  return userId === row.owner;
}

/** Whether a personal agent takes a request from this human (its owner always). */
export function mayAnswer(
  db: Database,
  agentMemberId: string,
  requester: string | null,
): boolean {
  const row = db
    .select({ owner: agent.ownerUserId, open: agent.answersOthers })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, agentMemberId))
    .get();
  if (!row?.owner) return true;
  return requester === row.owner || row.open;
}

/** The agent's file as this run may use it: a stranger's run gets a visitor's. */
export async function seatFileFor(
  db: Database,
  job: RunOf,
): Promise<AgentFile> {
  const file = await readWorkFile(db, job.agentMemberId);
  return actsForOwner(db, job)
    ? file
    : { ...file, header: visitorHeader(file.header) };
}
