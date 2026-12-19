import type { Sidebar, SidebarMember, SidebarRoom } from "@felis/shared";
import type { ThreadRights } from "../chat/message-actions.tsx";

/** The room a conversation belongs to, if it is a room's. */
export function roomOf(
  sidebar: Sidebar | undefined,
  threadId: string | undefined,
): SidebarRoom | undefined {
  return sidebar?.rooms.find(
    (room) =>
      room.mainThreadId === threadId ||
      room.threads.some((thread) => thread.id === threadId),
  );
}

/** Without the deleted agents, whose name only their past messages need. */
export function stillHere<T extends SidebarMember>(members: readonly T[]): T[] {
  return members.filter((member) => !member.retired);
}

/** Who sees a room; everyone outside rooms and in open ones. */
export function presentIn(
  room: SidebarRoom | undefined,
  members: readonly SidebarMember[],
): SidebarMember[] {
  const ids = room?.readerIds;
  const here = stillHere(members);
  return ids ? here.filter((m) => ids.includes(m.id)) : here;
}

/** Whom to name there: an agent that may only read would never answer. */
function nameableIn(
  room: SidebarRoom | undefined,
  members: readonly SidebarMember[],
): SidebarMember[] {
  const ids = room?.writerIds;
  return presentIn(room, members).filter(
    (m) => m.kind === "human" || !ids || ids.includes(m.id),
  );
}

/** What the reader may do in the room's conversations. */
export function roomRights(
  room: SidebarRoom | undefined,
): ThreadRights | undefined {
  return room && { write: room.mayWrite, moderate: room.mayManage };
}

export function participants(
  room: SidebarRoom | undefined,
  members: SidebarMember[],
  agentId?: string,
) {
  const present = nameableIn(room, members);
  const responder = present.find((member) =>
    room
      ? member.id === room.principalAgentMemberId
      : agentId !== undefined && member.agentId === agentId,
  );
  return { present, responder };
}
