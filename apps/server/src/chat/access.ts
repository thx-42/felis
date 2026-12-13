import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  channel,
  channelMember,
  member,
  projectAgentRight,
  thread,
  type upload,
} from "../db/schema.ts";
import { grantedRights, listGrants, type Rights } from "./room-grants.ts";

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
 * What a member may do in a channel: the room's default (everyone, or the
 * listed members), changed by the grants set on the room (D-228). Only rooms
 * have grants; a private conversation or a project's keeps its own rules. The
 * workspace's owner sees and manages every room, whatever is set (D-230).
 */
export function rightsOf(
  db: Database,
  room: Channel,
  memberId: string,
): Rights {
  const own = room.kind === "room" && room.projectId === null;
  const who = db.select().from(member).where(eq(member.id, memberId)).get();
  if (own && who?.role === "owner" && who.workspaceId === room.workspaceId) {
    return { view: true, write: true, upload: true, manage: true };
  }
  const base = defaultView(db, room, memberId);
  const granted = own ? grantedRights(db, room.id, memberId) : undefined;
  if (granted) return granted;
  // Agents change a room only when a grant says so (D-228).
  const human = who?.agentId == null;
  return {
    view: base,
    write: base,
    upload: base,
    manage: base && own && human,
  };
}

/**
 * Whether some of the workspace are kept out of the room: what is made or
 * noted there must not reach them by another way (D-230).
 */
export function isClosed(db: Database, room: Channel): boolean {
  if (room.kind !== "room" || room.projectId !== null) return false;
  if (room.restricted) return true;
  return listGrants(db, room.id).some((grant) => !grant.view);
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
