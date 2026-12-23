import {
  isOwner,
  type RoleBook,
  type RoomEntry,
  type RoomGrant,
  type RoomSettings,
  rankOf,
  roleRank,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  channel,
  channelMember,
  channelRole,
  roomCategory,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { rightsOf } from "./access.ts";
import { listGrants, setGrants } from "./room-grants.ts";
import { roomMemberIds } from "./room-members.ts";
import { actorOf, managedRoom, nextPosition, type Who } from "./rooms.ts";

type Room = typeof channel.$inferSelect;

/** The roles let into a room, besides the people named one by one. */
export function roomRoleIds(db: Database, channelId: string): string[] {
  return db
    .select({ id: channelRole.roleId })
    .from(channelRole)
    .where(eq(channelRole.channelId, channelId))
    .all()
    .map((row) => row.id);
}

/** Everything about a room, on one page, for whoever manages it (D-244). */
export function roomSettings(db: Database, who: Who, id: string): RoomSettings {
  const room = managedRoom(db, who, id);
  return {
    name: room.name ?? "",
    description: room.description,
    categoryId: room.categoryId,
    principal: room.principalGroupId
      ? { kind: "team", id: room.principalGroupId }
      : room.principalAgentMemberId
        ? { kind: "agent", id: room.principalAgentMemberId }
        : null,
    entry: room.restricted
      ? { memberIds: roomMemberIds(db, id), roleIds: roomRoleIds(db, id) }
      : null,
    grants: listGrants(db, id),
  };
}

const unknownSubject = () =>
  new AppError("NOT_FOUND", "chat:errors.grantSubjectNotFound");

const everyones = ["everyone", "member", "agent"];

function assertKnown(
  book: RoleBook,
  subjects: readonly Pick<RoomGrant, "kind" | "id">[],
): void {
  for (const { kind, id } of subjects) {
    const known =
      kind === "member"
        ? book.members.some((one) => one.id === id)
        : kind === "group"
          ? book.roles.some((role) => role.id === id)
          : everyones.includes(id);
    if (!known) throw unknownSubject();
  }
}

const sameRights = (a: RoomGrant | undefined, b: RoomGrant | undefined) =>
  a?.write === b?.write && a?.upload === b?.upload && a?.manage === b?.manage;

/** Nobody changes what someone, or a role, above them may do. */
function assertNotAbove(
  book: RoleBook,
  actorId: string,
  before: readonly RoomGrant[],
  after: readonly RoomGrant[],
): void {
  if (isOwner(book, actorId)) return;
  const own = rankOf(book, actorId);
  for (const { kind, id } of [...before, ...after]) {
    if (kind === "role") continue;
    const find = (grants: readonly RoomGrant[]) =>
      grants.find((one) => one.kind === kind && one.id === id);
    const gone = kind === "group" && roleRank(book, id) === -1;
    if (gone || sameRights(find(before), find(after))) continue;
    const rank = kind === "group" ? roleRank(book, id) : rankOf(book, id);
    if (rank < own) {
      throw new AppError("FORBIDDEN", "chat:errors.grantSubjectAbove");
    }
  }
}

/** Everyone, or the people and roles listed, always with whoever sets it. */
function setEntry(
  db: Database,
  room: Room,
  entry: RoomEntry | null,
  authorId: string,
): void {
  const channelId = room.id;
  db.delete(channelMember).where(eq(channelMember.channelId, channelId)).run();
  db.delete(channelRole).where(eq(channelRole.channelId, channelId)).run();
  db.update(channel)
    .set({ restricted: entry !== null })
    .where(eq(channel.id, channelId))
    .run();
  if (entry === null) return;
  const book = readRoleBook(db, room.workspaceId);
  const memberIds = [...new Set(entry.memberIds)];
  const roleIds = [...new Set(entry.roleIds)];
  assertKnown(book, [
    ...memberIds.map((id) => ({ kind: "member" as const, id })),
    ...roleIds.map((id) => ({ kind: "group" as const, id })),
  ]);
  for (const memberId of memberIds) {
    db.insert(channelMember).values({ channelId, memberId }).run();
  }
  for (const roleId of roleIds) {
    db.insert(channelRole).values({ channelId, roleId }).run();
  }
  if (rightsOf(db, { ...room, restricted: true }, authorId).view) return;
  db.insert(channelMember).values({ channelId, memberId: authorId }).run();
}

/** Nor keeps out of a room someone above them who was in it (D-244). */
function assertKeepsAbove(
  db: Database,
  book: RoleBook,
  input: { actorId: string; after: Room; seen: string[] },
): void {
  const own = rankOf(book, input.actorId);
  const out = input.seen.some(
    (id) => rankOf(book, id) < own && !rightsOf(db, input.after, id).view,
  );
  if (out) throw new AppError("FORBIDDEN", "chat:errors.entryAbove");
}

/** Who may enter and what each does there; its manager cannot lock itself out. */
export function setRoomAccess(
  db: Database,
  who: Who,
  id: string,
  access: Pick<RoomSettings, "entry" | "grants">,
): string {
  const room = managedRoom(db, who, id);
  const actor = actorOf(db, who, room.workspaceId);
  db.transaction(() => {
    const book = readRoleBook(db, room.workspaceId);
    assertKnown(book, access.grants);
    assertNotAbove(book, actor.id, listGrants(db, id), access.grants);
    const seen = book.members
      .map((one) => one.id)
      .filter((memberId) => rightsOf(db, room, memberId).view);
    setEntry(db, room, access.entry, actor.id);
    setGrants(db, id, access.grants);
    const now = { ...room, restricted: access.entry !== null };
    assertKeepsAbove(db, book, { actorId: actor.id, after: now, seen });
    if (!rightsOf(db, now, actor.id).manage) {
      throw new AppError("INVALID_REQUEST", "chat:errors.grantsLockOut");
    }
  });
  return room.workspaceId;
}

/** The agent that answers as of now: the one chosen, or the team's chief. */
function answering(
  db: Database,
  workspaceId: string,
  principal: RoomSettings["principal"],
): string | null {
  if (principal === null) return null;
  const book = readRoleBook(db, workspaceId);
  const answers =
    principal.kind === "agent"
      ? book.members.find((one) => one.agent && one.id === principal.id)?.id
      : book.roles.find((role) => role.team && role.id === principal.id)
          ?.chiefMemberId;
  if (!answers) throw new AppError("NOT_FOUND", "chat:errors.agentNotFound");
  return answers;
}

function assertCategory(db: Database, room: Room, id: string | null): void {
  if (id === null) return;
  const found = db
    .select({ workspaceId: roomCategory.workspaceId })
    .from(roomCategory)
    .where(eq(roomCategory.id, id))
    .get();
  if (found?.workspaceId !== room.workspaceId) {
    throw new AppError("NOT_FOUND", "chat:errors.categoryNotFound");
  }
}

/** Saves the whole page at once, or nothing of it. */
export function saveRoomSettings(
  db: Database,
  who: Who,
  id: string,
  input: RoomSettings,
): string {
  const room = managedRoom(db, who, id);
  const { workspaceId } = room;
  db.transaction(() => {
    const { principal, categoryId } = input;
    const answers = answering(db, workspaceId, principal);
    assertCategory(db, room, categoryId);
    db.update(channel)
      .set({
        name: input.name,
        description: input.description,
        principalAgentMemberId: principal?.kind === "agent" ? answers : null,
        principalGroupId: principal?.kind === "team" ? principal.id : null,
        ...(categoryId !== room.categoryId && {
          categoryId,
          position: nextPosition(db, workspaceId, categoryId),
        }),
      })
      .where(eq(channel.id, id))
      .run();
    setRoomAccess(db, who, id, input);
    const now = { ...room, restricted: input.entry !== null };
    if (answers !== null && !rightsOf(db, now, answers).write) {
      throw new AppError(
        "INVALID_REQUEST",
        "chat:errors.answeringAgentNotInRoom",
      );
    }
  });
  return workspaceId;
}
