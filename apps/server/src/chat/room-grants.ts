import {
  grantedRights,
  type RoomGrant,
  type RoomRights,
  usualRights,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, roomGrant } from "../db/schema.ts";
import { roleIdsOf } from "../roles/role-book.ts";

export type RoomRight = "view" | "write" | "upload" | "manage";
export type Rights = Record<RoomRight, boolean>;
export type GrantInput = RoomGrant;

/** What a member who sees the room does there, by its grants (D-244). */
export function grantsOf(
  db: Database,
  channelId: string,
  memberId: string,
): RoomRights {
  const grants = listGrants(db, channelId);
  if (grants.length === 0) return usualRights;
  const role = db
    .select({ role: member.role })
    .from(member)
    .where(eq(member.id, memberId))
    .get()?.role;
  return grantedRights(grants, {
    id: memberId,
    agent: role === "agent",
    roleIds: roleIdsOf(db, memberId),
  });
}

/** Replaces every grant of a room. */
export function setGrants(
  db: Database,
  channelId: string,
  grants: readonly GrantInput[],
): void {
  db.transaction((tx) => {
    tx.delete(roomGrant).where(eq(roomGrant.channelId, channelId)).run();
    if (grants.length === 0) return;
    tx.insert(roomGrant)
      .values(
        grants.map((grant) => ({
          channelId,
          subjectKind: grant.kind,
          subjectId: grant.id,
          canWrite: grant.write,
          canUpload: grant.upload,
          canManage: grant.manage,
        })),
      )
      .run();
  });
}

export function listGrants(db: Database, channelId: string): GrantInput[] {
  return db
    .select()
    .from(roomGrant)
    .where(eq(roomGrant.channelId, channelId))
    .all()
    .map((row) => ({
      kind: row.subjectKind,
      id: row.subjectId,
      write: row.canWrite,
      upload: row.canUpload,
      manage: row.canManage,
    }));
}
