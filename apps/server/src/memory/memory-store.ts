import type { SaveMemory } from "@felis/shared";
import { and, desc, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";
import { homeMemberOf, isOwnPrivateThread } from "../agents/seat.ts";
import { isClosed, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { member, memory } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { platformOfThread, recalledIn } from "./memory-platform.ts";

export { recalledIn };

export type MemoryRow = typeof memory.$inferSelect;

/**
 * The closed room of a conversation, if it is in one: what is noted there is
 * recalled there only (D-230).
 */
export function closedRoomOf(
  db: Database,
  threadId: string | undefined,
): string | undefined {
  const room = threadId ? threadPlace(db, threadId)?.channel : undefined;
  return room && isClosed(room) ? room.id : undefined;
}

/** One scope: an agent's own memory, or the shared one (null). */
export type Scope = { workspaceId: string; ownerMemberId: string | null };

const inScope = ({ workspaceId, ownerMemberId }: Scope) =>
  and(
    eq(memory.workspaceId, workspaceId),
    ownerMemberId === null
      ? isNull(memory.ownerMemberId)
      : eq(memory.ownerMemberId, ownerMemberId),
  );

const live = (now: Date) =>
  or(isNull(memory.expiresAt), gt(memory.expiresAt, now));

/** Removes memories whose end has passed. */
export function pruneExpired(db: Database, now = new Date()): void {
  db.delete(memory)
    .where(and(isNotNull(memory.expiresAt), lte(memory.expiresAt, now)))
    .run();
}

export function listMemories(db: Database, scope: Scope): MemoryRow[] {
  return db
    .select()
    .from(memory)
    .where(inScope(scope))
    .orderBy(desc(memory.updatedAt))
    .all();
}

export function findMemory(
  db: Database,
  workspaceId: string,
  id: string,
): MemoryRow | undefined {
  return db
    .select()
    .from(memory)
    .where(and(eq(memory.id, id), eq(memory.workspaceId, workspaceId)))
    .get();
}

export function memoryIn(
  db: Database,
  workspaceId: string,
  id: string,
): MemoryRow {
  const row = findMemory(db, workspaceId, id);
  if (!row) throw new AppError("MEMORY_NOT_FOUND", "api:errors.memoryNotFound");
  return row;
}

/** A temporary memory ends; a deduced one says how sure it is. */
function checked(db: Database, workspaceId: string, data: SaveMemory) {
  if (data.type === "temporary" && !data.expiresAt) {
    throw new AppError("INVALID_REQUEST", "api:errors.memoryNeedsExpiry");
  }
  if (data.ownerMemberId !== null) {
    const owner = db
      .select({ agentId: member.agentId })
      .from(member)
      .where(
        and(
          eq(member.id, data.ownerMemberId),
          eq(member.workspaceId, workspaceId),
        ),
      )
      .get();
    if (!owner?.agentId) {
      throw new AppError("INVALID_REQUEST", "api:errors.memoryOwner");
    }
  }
  return {
    ownerMemberId: data.ownerMemberId,
    type: data.type,
    confidence: data.type === "inferred" ? (data.confidence ?? "likely") : null,
    pinned: data.pinned,
    text: data.text,
    expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
  };
}

/**
 * Whether a personal agent takes the memory with it: only its own, kept at
 * home from its private conversation or written there by a human (D-112).
 */
function mayTravel(
  db: Database,
  ownerMemberId: string | null,
  sourceThreadId: string | undefined,
): boolean {
  if (ownerMemberId === null) return false;
  if (homeMemberOf(db, ownerMemberId) !== ownerMemberId) return false;
  return !sourceThreadId || isOwnPrivateThread(db, sourceThreadId);
}

/** What a visitor brought from home. */
export function broughtMemories(
  db: Database,
  agentMemberId: string,
  now = new Date(),
): MemoryRow[] {
  const home = homeMemberOf(db, agentMemberId);
  if (!home || home === agentMemberId) return [];
  return db
    .select()
    .from(memory)
    .where(
      and(eq(memory.ownerMemberId, home), eq(memory.travels, true), live(now)),
    )
    .orderBy(desc(memory.updatedAt))
    .all();
}

/** A memory rewritten outside the private conversation stays where it is. */
export function keepHome(db: Database, id: string): void {
  db.update(memory).set({ travels: false }).where(eq(memory.id, id)).run();
}

export function addMemory(
  db: Database,
  input: {
    workspaceId: string;
    authorMemberId: string;
    sourceThreadId?: string | undefined;
    sourceMessageId?: string | undefined;
    /** The person it is about: it then never leaves the conversations with them. */
    aboutUserId?: string | undefined;
    /** The closed room it must not leave (D-230). */
    roomId?: string | undefined;
  },
  data: SaveMemory,
  now = new Date(),
): MemoryRow {
  const row: MemoryRow = {
    id: newId(),
    workspaceId: input.workspaceId,
    ...checked(db, input.workspaceId, data),
    aboutUserId: input.aboutUserId ?? null,
    travels:
      input.aboutUserId === undefined &&
      mayTravel(db, data.ownerMemberId, input.sourceThreadId),
    authorMemberId: input.authorMemberId,
    sourceThreadId: input.sourceThreadId ?? null,
    roomId: input.roomId ?? null,
    sourceMessageId: input.sourceMessageId ?? null,
    platform: input.sourceThreadId
      ? platformOfThread(db, input.sourceThreadId)
      : null,
    platformOnly: data.platformOnly ?? false,
    createdAt: now,
    updatedAt: now,
  };
  db.insert(memory).values(row).run();
  return row;
}

export function updateMemory(
  db: Database,
  workspaceId: string,
  id: string,
  data: SaveMemory,
  now = new Date(),
): MemoryRow {
  const existing = memoryIn(db, workspaceId, id);
  db.update(memory)
    .set({
      ...checked(db, workspaceId, data),
      platformOnly: data.platformOnly ?? existing.platformOnly,
      updatedAt: now,
    })
    .where(eq(memory.id, id))
    .run();
  return memoryIn(db, workspaceId, id);
}

export function forgetMemory(
  db: Database,
  workspaceId: string,
  id: string,
): MemoryRow {
  const row = memoryIn(db, workspaceId, id);
  db.delete(memory).where(eq(memory.id, id)).run();
  return row;
}

function normalized(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** Ranks memories by how many query words match, accent-insensitively. */
export function rankMemories(
  rows: readonly MemoryRow[],
  query: string,
  limit = 30,
): MemoryRow[] {
  const words = [
    ...new Set((normalized(query).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8)),
  ];
  if (words.length === 0) return [];
  return rows
    .map((row) => {
      const text = normalized(row.text);
      const hits = words.reduce(
        (count, word) => count + (text.includes(word) ? 1 : 0),
        0,
      );
      return { row, hits };
    })
    .filter((entry) => entry.hits > 0)
    .sort(
      (a, b) =>
        b.hits - a.hits ||
        b.row.updatedAt.getTime() - a.row.updatedAt.getTime(),
    )
    .slice(0, limit)
    .map((entry) => entry.row);
}

/** Searches shared and own memories, ranking full-word matches ahead of partial ones. */
export function searchMemories(
  db: Database,
  input: {
    workspaceId: string;
    agentMemberId: string;
    query: string;
    /** Who speaks: what the agent knows of others stays out of reach. */
    requester?: string | null | undefined;
    /** Where it is searched: a closed room keeps its memories. */
    threadId?: string | undefined;
    /** A personal agent working for someone else: its private notes stay out. */
    stranger?: boolean;
    /** The moment expiry is checked against. */
    now?: Date | undefined;
  },
): MemoryRow[] {
  const now = input.now ?? new Date();
  pruneExpired(db, now);
  if ((normalized(input.query).match(/[\p{L}\p{N}]+/gu) ?? []).length === 0) {
    return [];
  }
  const here = input.threadId
    ? threadPlace(db, input.threadId)?.channel.id
    : undefined;
  const rows = db
    .select()
    .from(memory)
    .where(
      and(
        eq(memory.workspaceId, input.workspaceId),
        or(
          isNull(memory.ownerMemberId),
          eq(memory.ownerMemberId, input.agentMemberId),
        ),
        or(isNull(memory.roomId), eq(memory.roomId, here ?? "")),
        or(
          isNull(memory.aboutUserId),
          eq(memory.aboutUserId, input.requester ?? ""),
        ),
        live(now),
        ...(input.stranger ? [eq(memory.travels, false)] : []),
      ),
    )
    .orderBy(desc(memory.updatedAt))
    .all();
  return rankMemories(rows, input.query, 30);
}
