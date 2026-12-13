import type {
  CreatedRoom,
  CreateRoom,
  EditRoom,
  MoveRoom,
} from "@felis/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { requireMember } from "../api/session.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, member, roomCategory, run, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { openGoalsIn } from "../goals/goal-store.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { RunService } from "../runs/service.ts";
import { inChannel, rightsOf } from "./access.ts";
import { isRoom } from "./room-kind.ts";
import { roomMemberIds, setRoomMembers } from "./room-members.ts";
import { reordered } from "./room-order.ts";

type Row = typeof channel.$inferSelect;

/** Who acts: a person by their user id, or a member (an agent) by its id. */
export type Who = string | { memberId: string };

export function actorOf(db: Database, who: Who, workspaceId: string) {
  if (typeof who === "string") return requireMember(db, who, workspaceId);
  const found = db
    .select()
    .from(member)
    .where(
      and(eq(member.id, who.memberId), eq(member.workspaceId, workspaceId)),
    )
    .get();
  if (!found) throw new AppError("NOT_FOUND", "api:errors.workspaceNotFound");
  return found;
}

/** The room, if the user belongs to its workspace. DMs are not rooms. */
export function roomFor(db: Database, who: Who, id: string): Row {
  const row = db
    .select()
    .from(channel)
    .where(and(eq(channel.id, id), isRoom()))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.roomNotFound");
  const reader = actorOf(db, who, row.workspaceId);
  if (!inChannel(db, row, reader.id)) {
    throw new AppError("NOT_FOUND", "chat:errors.roomNotFound");
  }
  return row;
}

/** The room, if the actor may change it (D-228). */
export function managedRoom(db: Database, who: Who, id: string): Row {
  const room = roomFor(db, who, id);
  const actor = actorOf(db, who, room.workspaceId);
  if (!rightsOf(db, room, actor.id).manage) {
    throw new AppError("ROOM_FORBIDDEN", "chat:errors.roomNoManage");
  }
  return room;
}

/** The ids of the rooms of one category (or of none), in order. */
function groupIds(
  db: Database,
  workspaceId: string,
  categoryId: string | null,
): string[] {
  return db
    .select({ id: channel.id })
    .from(channel)
    .where(
      and(
        eq(channel.workspaceId, workspaceId),
        isRoom(),
        categoryId === null
          ? isNull(channel.categoryId)
          : eq(channel.categoryId, categoryId),
      ),
    )
    .orderBy(asc(channel.position), asc(channel.id))
    .all()
    .map((row) => row.id);
}

export function nextPosition(
  db: Database,
  workspaceId: string,
  categoryId: string | null,
): number {
  return groupIds(db, workspaceId, categoryId).length;
}

function place(db: Database, categoryId: string | null, ids: string[]): void {
  for (const [position, id] of ids.entries()) {
    db.update(channel)
      .set({ categoryId, position })
      .where(eq(channel.id, id))
      .run();
  }
}

/** Moves every room of a group after those of another. */
export function appendToGroup(
  db: Database,
  workspaceId: string,
  from: string,
  to: string | null,
): void {
  const moved = groupIds(db, workspaceId, from);
  place(db, to, [...groupIds(db, workspaceId, to), ...moved]);
}

function assertCategory(
  db: Database,
  workspaceId: string,
  categoryId: string | null,
): void {
  if (categoryId === null) return;
  const found = db
    .select({ workspaceId: roomCategory.workspaceId })
    .from(roomCategory)
    .where(eq(roomCategory.id, categoryId))
    .get();
  if (found?.workspaceId !== workspaceId) {
    throw new AppError("NOT_FOUND", "chat:errors.categoryNotFound");
  }
}

function assertAgent(db: Database, workspaceId: string, id: string): void {
  const found = db.select().from(member).where(eq(member.id, id)).get();
  if (found?.workspaceId !== workspaceId || found.agentId === null) {
    throw new AppError("NOT_FOUND", "chat:errors.agentNotFound");
  }
}

/** A new room, last of its group, with a first thread to write in. */
export function createRoom(
  db: Database,
  userId: Who,
  workspaceId: string,
  input: CreateRoom,
): CreatedRoom {
  const author = actorOf(db, userId, workspaceId);
  assertCategory(db, workspaceId, input.categoryId);
  assertAgent(db, workspaceId, input.principalAgentMemberId);
  const locale = workspaceLocale(db, workspaceId);
  const id = newId();
  return db.transaction(() => {
    db.insert(channel)
      .values({
        id,
        workspaceId,
        kind: "room",
        name: input.name,
        principalAgentMemberId: input.principalAgentMemberId,
        categoryId: input.categoryId,
        position: nextPosition(db, workspaceId, input.categoryId),
      })
      .run();
    const threadId = newId();
    db.insert(thread)
      .values({
        id: threadId,
        channelId: id,
        title: translate(locale, "chat:threads.roomTitle"),
        isMain: true,
        createdByMemberId: author.id,
        createdAt: new Date(),
      })
      .run();
    setRoomMembers(
      db,
      { id, workspaceId },
      {
        memberIds: input.memberIds ?? null,
        authorId: author.id,
        principalId: input.principalAgentMemberId,
      },
    );
    return { id, threadId };
  });
}

export function editRoom(
  db: Database,
  userId: Who,
  id: string,
  { name, description, memberIds, principalAgentMemberId }: EditRoom,
): string {
  const room = managedRoom(db, userId, id);
  const { workspaceId } = room;
  const principalId = principalAgentMemberId ?? room.principalAgentMemberId;
  if (principalAgentMemberId !== undefined) {
    assertAgent(db, workspaceId, principalAgentMemberId);
  }
  db.transaction(() => {
    db.update(channel)
      .set({
        name,
        principalAgentMemberId: principalId,
        ...(description !== undefined && { description }),
      })
      .where(eq(channel.id, id))
      .run();
    // A new answering agent must also be in an already restricted room.
    const current = room.restricted ? roomMemberIds(db, id) : null;
    const wanted = memberIds === undefined ? current : memberIds;
    setRoomMembers(db, room, {
      memberIds: wanted,
      authorId: actorOf(db, userId, workspaceId).id,
      principalId,
    });
  });
  return room.workspaceId;
}

export function moveRoom(
  db: Database,
  userId: Who,
  id: string,
  { categoryId, beforeId }: MoveRoom,
): string {
  const { workspaceId } = managedRoom(db, userId, id);
  assertCategory(db, workspaceId, categoryId);
  db.transaction(() => {
    const ids = groupIds(db, workspaceId, categoryId);
    place(db, categoryId, reordered(ids, id, beforeId));
  });
  return workspaceId;
}

/** Stops the room's replies, then deletes it with its threads and messages. */
export async function deleteRoom(
  db: Database,
  runs: RunService,
  userId: Who,
  id: string,
): Promise<string> {
  const room = managedRoom(db, userId, id);
  const open = db
    .select({ id: run.id })
    .from(run)
    .innerJoin(thread, eq(thread.id, run.threadId))
    .where(
      and(
        eq(thread.channelId, id),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .all();
  for (const entry of open) await runs.cancel(entry.id);
  // The goals born in a closed room go with it: their agents stop first.
  for (const goal of openGoalsIn(db, { roomId: id })) {
    await runs.goals.stop(goal);
  }
  db.delete(channel).where(eq(channel.id, id)).run();
  return room.workspaceId;
}
