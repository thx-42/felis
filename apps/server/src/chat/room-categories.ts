import type { CreateRoomCategory, RoomCategory } from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import { requireMember } from "../api/session.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, roomCategory } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { reordered } from "./room-order.ts";
import { appendToGroup, managedRoom, nextPosition } from "./rooms.ts";

type Row = typeof roomCategory.$inferSelect;

/** The category, if the user belongs to its workspace. */
function categoryFor(db: Database, userId: string, id: string): Row {
  const row = db
    .select()
    .from(roomCategory)
    .where(eq(roomCategory.id, id))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.categoryNotFound");
  requireMember(db, userId, row.workspaceId);
  return row;
}

export function listRoomCategories(
  db: Database,
  workspaceId: string,
): RoomCategory[] {
  return db
    .select({ id: roomCategory.id, name: roomCategory.name })
    .from(roomCategory)
    .where(eq(roomCategory.workspaceId, workspaceId))
    .orderBy(asc(roomCategory.position), asc(roomCategory.id))
    .all();
}

/** Creates a category, last, and moves the given rooms into it. */
export function createRoomCategory(
  db: Database,
  userId: string,
  workspaceId: string,
  input: CreateRoomCategory,
): RoomCategory {
  const id = newId();
  // One SQLite connection: what runs on `db` here is in the transaction.
  db.transaction(() => {
    const position = listRoomCategories(db, workspaceId).length;
    db.insert(roomCategory)
      .values({
        id,
        workspaceId,
        name: input.name,
        position,
        createdAt: new Date(),
      })
      .run();
    if (input.roomIds.length === 0) return;
    for (const roomId of new Set(input.roomIds)) {
      const room = managedRoom(db, userId, roomId);
      if (room.workspaceId !== workspaceId) {
        throw new AppError("NOT_FOUND", "chat:errors.roomNotInWorkspace");
      }
      const place = nextPosition(db, workspaceId, id);
      db.update(channel)
        .set({ categoryId: id, position: place })
        .where(eq(channel.id, room.id))
        .run();
    }
  });
  return { id, name: input.name };
}

export function renameRoomCategory(
  db: Database,
  userId: string,
  id: string,
  name: string,
): string {
  const row = categoryFor(db, userId, id);
  db.update(roomCategory).set({ name }).where(eq(roomCategory.id, id)).run();
  return row.workspaceId;
}

export function moveRoomCategory(
  db: Database,
  userId: string,
  id: string,
  beforeId: string | null,
): string {
  const { workspaceId } = categoryFor(db, userId, id);
  db.transaction(() => {
    const ids = listRoomCategories(db, workspaceId).map((entry) => entry.id);
    for (const [position, entry] of reordered(ids, id, beforeId).entries()) {
      db.update(roomCategory)
        .set({ position })
        .where(eq(roomCategory.id, entry))
        .run();
    }
  });
  return workspaceId;
}

/** Deletes the category only: its rooms go back to the top of the list. */
export function deleteRoomCategory(
  db: Database,
  userId: string,
  id: string,
): string {
  const { workspaceId } = categoryFor(db, userId, id);
  db.transaction(() => {
    appendToGroup(db, workspaceId, id, null);
    db.delete(roomCategory).where(eq(roomCategory.id, id)).run();
  });
  return workspaceId;
}
