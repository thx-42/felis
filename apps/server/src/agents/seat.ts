import type { AgentFile, AgentHeader } from "@felis/shared";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, channel, member, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readAgentFile } from "./agent-store.ts";

/**
 * An agent in one workspace. A personal agent is seated in each workspace of
 * its human; anywhere but at home it is a visitor (D-112).
 */
export function seatOf(db: Database, memberId: string) {
  const row = db
    .select({
      agentId: agent.id,
      filePath: agent.filePath,
      workspaceId: member.workspaceId,
      homeWorkspaceId: agent.workspaceId,
      ownerUserId: agent.ownerUserId,
      worksIn: agent.worksIn,
    })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, memberId))
    .get();
  if (!row) return undefined;
  const { worksIn, ...seat } = row;
  const away = row.workspaceId !== row.homeWorkspaceId;
  return {
    ...seat,
    away,
    /** Its owner lets it use its tools and computers here (D-229). */
    works: !away || (worksIn?.includes(row.workspaceId) ?? false),
  };
}

function existingSeat(db: Database, memberId: string) {
  const seat = seatOf(db, memberId);
  if (!seat) throw new AppError("NOT_FOUND", "runs:errors.agentNotFound");
  return seat;
}

/** What a visitor keeps: who it is and what thinks for it, no power. */
export function visitorHeader(header: AgentHeader): AgentHeader {
  const {
    computer: _computer,
    computers: _computers,
    access: _access,
    mcp: _mcp,
    delegates: _delegates,
    heartbeat: _heartbeat,
    reportsTo: _reportsTo,
    directLine: _directLine,
    manageReports: _manageReports,
    launchGoals: _launchGoals,
    ...rest
  } = header;
  return rest;
}

/** Its tools and computers follow it; its place among the agents does not. */
function workingHeader(header: AgentHeader): AgentHeader {
  const { computer, computers, access, mcp, delegates } = header;
  return {
    ...visitorHeader(header),
    ...(computer !== undefined && { computer }),
    ...(computers !== undefined && { computers }),
    ...(access !== undefined && { access }),
    ...(mcp !== undefined && { mcp }),
    ...(delegates !== undefined && { delegates }),
  };
}

/**
 * The agent's file as its owner lets it work where the member is. Only for
 * what a run acting for the owner does: `seatFileFor` decides that.
 */
export async function readWorkFile(
  db: Database,
  memberId: string,
): Promise<AgentFile> {
  const seat = existingSeat(db, memberId);
  if (!seat.away || !seat.works) return readSeatFile(db, memberId);
  const file = await readAgentFile(seat.filePath);
  return { ...file, header: workingHeader(file.header) };
}

/** The agent's file as it applies where the member is: a visitor's, away. */
export async function readSeatFile(
  db: Database,
  memberId: string,
): Promise<AgentFile> {
  const seat = existingSeat(db, memberId);
  const file = await readAgentFile(seat.filePath);
  return seat.away ? { ...file, header: visitorHeader(file.header) } : file;
}

/** Where the agent's providers, servers and computers are: at home. */
export function homeOf(db: Database, memberId: string): string {
  return existingSeat(db, memberId).homeWorkspaceId;
}

/** A personal agent's member at home. */
export function homeMemberOf(db: Database, memberId: string) {
  const seat = seatOf(db, memberId);
  if (!seat?.ownerUserId) return undefined;
  return db
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.agentId, seat.agentId),
        eq(member.workspaceId, seat.homeWorkspaceId),
      ),
    )
    .get()?.id;
}

const human = alias(member, "human");

/**
 * The private conversation between a personal agent and its human: it belongs
 * to no workspace's knowledge, so what is learned there may travel.
 */
export function isOwnPrivateThread(db: Database, threadId: string): boolean {
  const row = db
    .select({ id: thread.id })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .innerJoin(member, eq(member.id, channel.principalAgentMemberId))
    .innerJoin(
      agent,
      and(
        eq(agent.id, member.agentId),
        eq(agent.workspaceId, channel.workspaceId),
      ),
    )
    // The human in the conversation must be its owner: anyone else reaching
    // the agent there, with or without an account, is a stranger (D-296).
    .innerJoin(
      human,
      and(
        eq(human.id, channel.dmMemberId),
        eq(human.userId, agent.ownerUserId),
      ),
    )
    .where(
      and(
        eq(thread.id, threadId),
        eq(channel.kind, "dm"),
        isNotNull(agent.ownerUserId),
        // A workflow brings the workspace's data along with it.
        isNull(thread.workflowRunId),
      ),
    )
    .get();
  return row !== undefined;
}

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export function insertSeat(
  tx: Transaction,
  workspaceId: string,
  agentId: string,
): string {
  const id = newId();
  tx.insert(member)
    .values({ id, workspaceId, agentId, role: "agent", joinedAt: new Date() })
    .run();
  return id;
}

/** Seats the human's personal agents in a workspace they just joined. */
export function seatPersonalAgents(
  tx: Transaction,
  userId: string,
  workspaceId: string,
): void {
  const owned = tx
    .select({ id: agent.id })
    .from(agent)
    .where(and(eq(agent.ownerUserId, userId), isNull(agent.retiredAt)))
    .all();
  for (const { id } of owned) insertSeat(tx, workspaceId, id);
}

/** Every workspace the human is in. */
export function workspacesOf(tx: Transaction, userId: string): string[] {
  return tx
    .select({ id: member.workspaceId })
    .from(member)
    .where(eq(member.userId, userId))
    .all()
    .map((row) => row.id);
}
