import type { RoleBook } from "./role.ts";
import { hasRight, isOwner, rolesOf } from "./role-rules.ts";
import type { RoomEntry, RoomGrant } from "./room.ts";

/**
 * Who enters a room and what each does there (D-228, D-244): decided by the
 * server and shown by the settings page with the same rules.
 */

export type RoomRights = Pick<RoomGrant, "write" | "upload" | "manage">;

/** What nobody set: everyone who sees the room writes and sends files. */
export const usualRights: RoomRights = {
  write: true,
  upload: true,
  manage: false,
};

/**
 * What the grants give a member: their own row wins; else their roles' rows,
 * added up; else the row of all humans or all agents; else everyone's.
 */
export function grantedRights(
  grants: readonly RoomGrant[],
  who: { id: string; agent: boolean; roleIds: readonly string[] },
): RoomRights {
  const kindOf = who.agent ? "agent" : "member";
  const tiers: ((grant: RoomGrant) => boolean)[] = [
    ({ kind, id }) => kind === "member" && id === who.id,
    ({ kind, id }) => kind === "group" && who.roleIds.includes(id),
    ({ kind, id }) => kind === "role" && id === kindOf,
    ({ kind, id }) => kind === "role" && id === "everyone",
  ];
  const found = tiers
    .map((tier) => grants.filter(tier))
    .find((rows) => rows.length > 0);
  if (!found) return usualRights;
  return {
    write: found.some((row) => row.write),
    upload: found.some((row) => row.upload),
    manage: found.some((row) => row.manage),
  };
}

/** The owner, and whoever manages every room, do all of it everywhere. */
const everywhere = (book: RoleBook, id: string) =>
  isOwner(book, id) || hasRight(book, id, "rooms");

export function entersRoom(
  book: RoleBook,
  entry: RoomEntry | null,
  id: string,
): boolean {
  if (entry === null || everywhere(book, id)) return true;
  if (entry.memberIds.includes(id)) return true;
  return rolesOf(book, id).some((role) => entry.roleIds.includes(role.id));
}

export function rightsInRoom(
  book: RoleBook,
  room: { entry: RoomEntry | null; grants: readonly RoomGrant[] },
  id: string,
): RoomRights {
  if (everywhere(book, id)) return { write: true, upload: true, manage: true };
  if (!entersRoom(book, room.entry, id)) {
    return { write: false, upload: false, manage: false };
  }
  return grantedRights(room.grants, {
    id,
    agent: book.members.find((one) => one.id === id)?.agent === true,
    roleIds: rolesOf(book, id).map((role) => role.id),
  });
}
