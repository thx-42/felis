import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  channel,
  channelMember,
  channelRole,
  member,
  projectAgentRight,
  thread,
  type upload,
} from "../db/schema.ts";
import { managesRooms, roleIdsOf } from "../roles/role-book.ts";
import { grantedRights, type Rights } from "./room-grants.ts";

type Channel = typeof channel.$inferSelect;
type Thread = typeof thread.$inferSelect;

function isHuman(db: Database, workspaceId: string, memberId: string) {
  const row = db
    .select({ userId: member.userId })
    .from(member)
    .where(and(eq(member.id, memberId), eq(member.workspaceId, workspaceId)))
    .get();
  return row?.userId != null;
}

/** A private conversation of two agents: every human may read and step in (D-082). */
export function betweenAgents(db: Database, room: Channel): boolean {
  if (room.kind !== "dm" || !room.dmMemberId) return false;
  const row = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, room.dmMemberId))
    .get();
  return row?.agentId != null;
}

/** A project's conversation: every human, and the agents given the project (D-141). */
function inProject(db: Database, projectId: string, memberId: string) {
  const row = db
    .select({ userId: member.userId, right: projectAgentRight.right })
    .from(member)
    .leftJoin(
      projectAgentRight,
      and(
        eq(projectAgentRight.agentId, member.agentId),
        eq(projectAgentRight.projectId, projectId),
      ),
    )
    .where(eq(member.id, memberId))
    .get();
  return row !== undefined && (row.userId !== null || row.right !== null);
}

/** Whether a member, human or agent, may be in this channel (D-061, D-082). */
export function inChannel(
  db: Database,
  room: Channel,
  memberId: string,
): boolean {
  return rightsOf(db, room, memberId).view;
}

/**
 * What a member may do in a channel: who sees it (everyone, or the people and
 * roles let in), then what the grants set on the room say (D-228, D-244). Only
 * rooms have grants; a private conversation or a project's keeps its own
 * rules. The owner, and whoever manages every room, do all of it everywhere.
 */
export function rightsOf(
  db: Database,
  room: Channel,
  memberId: string,
): Rights {
  const own = room.kind === "room" && room.projectId === null;
  const who = db.select().from(member).where(eq(member.id, memberId)).get();
  const here = who?.workspaceId === room.workspaceId;
  if (own && here && (who.role === "owner" || managesRooms(db, memberId))) {
    return { view: true, write: true, upload: true, manage: true };
  }
  const view = defaultView(db, room, memberId);
  if (!own) return { view, write: view, upload: view, manage: false };
  if (!view) return { view, write: false, upload: false, manage: false };
  return { view, ...grantedRights(db, room.id, memberId) };
}

/**
 * Whether some of the workspace are kept out of the room: what is made or
 * noted there must not reach them by another way (D-230).
 */
export function isClosed(room: Channel): boolean {
  if (room.kind !== "room" || room.projectId !== null) return false;
  return room.restricted;
}

/**
 * Whether the member may remove what others wrote: whoever manages the room.
 * A private conversation or a project's has no manager: those who write do.
 */
export function moderates(db: Database, room: Channel, memberId: string) {
  const { write, manage } = rightsOf(db, room, memberId);
  const own = room.kind === "room" && room.projectId === null;
  return own ? manage : write;
}

/** Whether the member writes in the room: a human posting, an agent answering. */
export function writesIn(db: Database, room: Channel, memberId: string) {
  return rightsOf(db, room, memberId).write;
}

function defaultView(db: Database, room: Channel, memberId: string): boolean {
  if (room.projectId !== null) return inProject(db, room.projectId, memberId);
  if (room.kind === "dm") {
    if ([room.dmMemberId, room.principalAgentMemberId].includes(memberId)) {
      return true;
    }
    return betweenAgents(db, room) && isHuman(db, room.workspaceId, memberId);
  }
  if (!room.restricted) return true;
  const row = db
    .select({ id: channelMember.memberId })
    .from(channelMember)
    .where(
      and(
        eq(channelMember.channelId, room.id),
        eq(channelMember.memberId, memberId),
      ),
    )
    .get();
  return row !== undefined || entersByRole(db, room.id, memberId);
}

/** One of the member's roles was let into the room. */
function entersByRole(db: Database, channelId: string, memberId: string) {
  const roleIds = roleIdsOf(db, memberId);
  if (roleIds.length === 0) return false;
  const row = db
    .select({ id: channelRole.roleId })
    .from(channelRole)
    .where(
      and(
        eq(channelRole.channelId, channelId),
        inArray(channelRole.roleId, roleIds),
      ),
    )
    .get();
  return row !== undefined;
}

/** A temporary thread is only its author's; anyone else must be in the room. */
export function readsThread(
  db: Database,
  place: { channel: Channel; thread: Thread },
  memberId: string,
): boolean {
  const { temporary, createdByMemberId } = place.thread;
  if (temporary && createdByMemberId !== memberId) return false;
  return inChannel(db, place.channel, memberId);
}

export function threadPlace(db: Database, threadId: string) {
  return db
    .select({ channel, thread })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(eq(thread.id, threadId))
    .get();
}

/** Of these members, those who may write in the thread's channel. */
export function writersIn(
  db: Database,
  threadId: string,
  memberIds: string[],
): string[] {
  const place = threadPlace(db, threadId);
  if (!place) return [];
  return memberIds.filter((id) => writesIn(db, place.channel, id));
}

/** Of these members, those who may be in the thread's channel. */
export function allowedIn(
  db: Database,
  threadId: string,
  memberIds: string[],
): string[] {
  const place = threadPlace(db, threadId);
  if (!place) return [];
  return memberIds.filter((id) => inChannel(db, place.channel, id));
}

/** A file follows the conversation it was sent in, while that one exists. */
export function readsFile(
  db: Database,
  row: Pick<typeof upload.$inferSelect, "threadId">,
  memberId: string,
): boolean {
  if (row.threadId === null) return true;
  const place = threadPlace(db, row.threadId);
  return place !== undefined && readsThread(db, place, memberId);
}
