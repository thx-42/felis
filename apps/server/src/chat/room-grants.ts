import type { RoomGrant } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, roomGrant } from "../db/schema.ts";
import { roleIdsOf } from "../roles/role-book.ts";

export type RoomRight = "view" | "write" | "upload" | "manage";
export type Rights = Record<RoomRight, boolean>;
export type GrantInput = RoomGrant;
type Granted = Omit<Rights, "view">;

/** What nobody set: everyone who sees the room writes and sends files. */
export const usual: Granted = { write: true, upload: true, manage: false };

/**
 * What a member who sees the room does there (D-244): their own row wins;
 * else their roles' rows, added up; else the row of all humans or all agents;
 * else everyone's.
 */
export function grantedRights(
  db: Database,
  channelId: string,
  memberId: string,
): Granted {
  const rows = db
    .select()
    .from(roomGrant)
    .where(eq(roomGrant.channelId, channelId))
    .all();
  if (rows.length === 0) return usual;
  const role = db
    .select({ role: member.role })
    .from(member)
    .where(eq(member.id, memberId))
    .get()?.role;
  const kindOf = role === "agent" ? "agent" : "member";
  const roleIds = roleIdsOf(db, memberId);
  const tiers = [
    (row: (typeof rows)[number]) =>
      row.subjectKind === "member" && row.subjectId === memberId,
    (row: (typeof rows)[number]) =>
      row.subjectKind === "group" && roleIds.includes(row.subjectId),
    (row: (typeof rows)[number]) =>
      row.subjectKind === "role" && row.subjectId === kindOf,
    (row: (typeof rows)[number]) =>
      row.subjectKind === "role" && row.subjectId === "everyone",
  ];
  const found = tiers.map((tier) => rows.filter(tier)).find((all) => all[0]);
  if (!found) return usual;
  return {
    write: found.some((row) => row.canWrite),
    upload: found.some((row) => row.canUpload),
    manage: found.some((row) => row.canManage),
  };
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
