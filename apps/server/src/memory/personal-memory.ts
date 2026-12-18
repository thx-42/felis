import type { SaveMemory } from "@felis/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, member, memory } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  addMemory,
  forgetMemory,
  type MemoryRow,
  updateMemory,
} from "./memory-store.ts";

export type PersonalHome = {
  agentId: string;
  homeWorkspaceId: string;
  homeMemberId: string;
  ownerMemberId: string;
};

/**
 * Resolves a personal agent owned by `userId` and its canonical home seats.
 * Fails with NOT_FOUND for workspace agents, retired agents, or other owners.
 */
export function personalHome(
  db: Database,
  userId: string,
  agentId: string,
): PersonalHome {
  const row = db
    .select({ id: agent.id, workspaceId: agent.workspaceId })
    .from(agent)
    .where(
      and(
        eq(agent.id, agentId),
        eq(agent.ownerUserId, userId),
        isNull(agent.retiredAt),
      ),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  const homeMember = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, row.id), eq(member.workspaceId, row.workspaceId)),
    )
    .get();
  const ownerMember = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.userId, userId), eq(member.workspaceId, row.workspaceId)),
    )
    .get();
  if (!homeMember || !ownerMember) {
    throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  }
  return {
    agentId: row.id,
    homeWorkspaceId: row.workspaceId,
    homeMemberId: homeMember.id,
    ownerMemberId: ownerMember.id,
  };
}

/** Portable memories belonging to one personal agent, independent of workspaces. */
export function listPersonalMemories(
  db: Database,
  home: PersonalHome,
): MemoryRow[] {
  return db
    .select()
    .from(memory)
    .where(
      and(
        eq(memory.workspaceId, home.homeWorkspaceId),
        eq(memory.ownerMemberId, home.homeMemberId),
        eq(memory.travels, true),
      ),
    )
    .orderBy(desc(memory.updatedAt))
    .all();
}

export function personalMemoryIn(
  db: Database,
  home: PersonalHome,
  id: string,
): MemoryRow {
  const row = db
    .select()
    .from(memory)
    .where(
      and(
        eq(memory.id, id),
        eq(memory.workspaceId, home.homeWorkspaceId),
        eq(memory.ownerMemberId, home.homeMemberId),
        eq(memory.travels, true),
      ),
    )
    .get();
  if (!row) throw new AppError("MEMORY_NOT_FOUND", "api:errors.memoryNotFound");
  return row;
}

export function addPersonalMemory(
  db: Database,
  home: PersonalHome,
  data: SaveMemory,
  now = new Date(),
): MemoryRow {
  return addMemory(
    db,
    { workspaceId: home.homeWorkspaceId, authorMemberId: home.ownerMemberId },
    { ...data, ownerMemberId: home.homeMemberId },
    now,
  );
}

export function updatePersonalMemory(
  db: Database,
  home: PersonalHome,
  id: string,
  data: SaveMemory,
  now = new Date(),
): MemoryRow {
  personalMemoryIn(db, home, id);
  return updateMemory(
    db,
    home.homeWorkspaceId,
    id,
    { ...data, ownerMemberId: home.homeMemberId },
    now,
  );
}

export function forgetPersonalMemory(
  db: Database,
  home: PersonalHome,
  id: string,
): MemoryRow {
  personalMemoryIn(db, home, id);
  return forgetMemory(db, home.homeWorkspaceId, id);
}

/** Looks up one of the agent's travelling personal memories by id. */
export function findTravellingMemory(
  db: Database,
  homeMemberId: string,
  id: string,
): MemoryRow | undefined {
  return db
    .select()
    .from(memory)
    .where(
      and(
        eq(memory.id, id),
        eq(memory.ownerMemberId, homeMemberId),
        eq(memory.travels, true),
      ),
    )
    .get();
}
