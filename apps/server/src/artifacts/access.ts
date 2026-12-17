import type { ArtifactSummary, ArtifactVisibility } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { isClosed, rightsOf, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { channel, member, run, thread } from "../db/schema.ts";

export function memberOf(db: Database, userId: string, workspaceId: string) {
  return db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.workspaceId, workspaceId)))
    .get();
}

/**
 * What a viewer may do with an artifact: nothing, look at what is public,
 * read it as a member, or also manage it.
 */
export type Reach = "none" | "view" | "read" | "manage";

export const readsAsMember = (reach: Reach): boolean =>
  reach === "read" || reach === "manage";

/** A room's artifact follows the rights in the room (D-230). */
function roomReach(
  db: Database,
  found: ArtifactSummary,
  userId: string,
  memberId: string,
): Reach {
  const room = db
    .select()
    .from(channel)
    .where(eq(channel.id, found.roomId ?? ""))
    .get();
  if (!room) return found.ownerUserId === userId ? "manage" : "none";
  const rights = rightsOf(db, room, memberId);
  if (!rights.view) return "none";
  return rights.write ? "manage" : "read";
}

/**
 * Public: anyone looks. Workspace: its members. Room: those who see it. Private: the human it was
 * made for, or, without one, the workspace's members. Only members manage.
 */
export function reachOf(
  db: Database,
  found: ArtifactSummary,
  userId: string | undefined,
): Reach {
  const inside =
    userId === undefined ? undefined : memberOf(db, userId, found.workspaceId);
  if (found.visibility === "room") {
    return userId !== undefined && inside
      ? roomReach(db, found, userId, inside.id)
      : "none";
  }
  const owned =
    found.visibility !== "private" ||
    found.ownerUserId === null ||
    found.ownerUserId === userId;
  if (inside && owned) return "manage";
  return found.visibility === "public" ? "view" : "none";
}

/**
 * An agent reaches the artifacts of its workspace that are not private, and
 * a private one from the conversation it was born in (D-121) or for the human
 * it belongs to (D-279), a room's only from that room: elsewhere, it would
 * show it to those kept out (D-230).
 */
export function agentReaches(
  db: Database,
  found: ArtifactSummary,
  where: { workspaceId: string; threadId: string; runId?: string },
): boolean {
  if (found.workspaceId !== where.workspaceId) return false;
  if (found.visibility === "room") {
    return threadPlace(db, where.threadId)?.channel.id === found.roomId;
  }
  return (
    found.visibility !== "private" ||
    found.threadId === where.threadId ||
    found.chatThreadId === where.threadId ||
    (where.runId !== undefined && askedByOwner(db, found, where.runId))
  );
}

/**
 * A private one is its human's: an agent they ask in their own private
 * conversation, wherever it is, may read it, so a design made apart becomes
 * an app or code (D-279). Never in a room, nor between agents: everyone there
 * would read what the agent says of it.
 */
function askedByOwner(
  db: Database,
  found: ArtifactSummary,
  runId: string,
): boolean {
  if (found.ownerUserId === null) return false;
  const row = db
    .select({ by: run.requesterUserId, human: member.userId })
    .from(run)
    .innerJoin(thread, eq(thread.id, run.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .innerJoin(member, eq(member.id, channel.dmMemberId))
    .where(and(eq(run.id, runId), eq(channel.kind, "dm")))
    .get();
  return row?.by === found.ownerUserId && row.human === found.ownerUserId;
}

/**
 * Who sees an artifact as it is born: a private conversation's, its human
 * alone (D-121); a closed room's, those who see the room (D-230).
 */
export function bornVisible(
  db: Database,
  threadId: string,
): ArtifactVisibility {
  const room = threadPlace(db, threadId)?.channel;
  if (room?.kind === "dm") return "private";
  return room && isClosed(room) ? "room" : "workspace";
}
