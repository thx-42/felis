import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, orgPlace, roomGrant } from "../db/schema.ts";

export type RoomRight = "view" | "write" | "upload" | "manage";
export type Rights = Record<RoomRight, boolean>;
export type GrantSubject = {
  kind: "member" | "group" | "role";
  id: string;
};

/** The most specific first: a person or agent, then its group, then its role. */
const tiers = ["member", "group", "role"] as const;

function subjectsOf(db: Database, memberId: string): GrantSubject[] {
  const row = db
    .select({ role: member.role, groupId: orgPlace.groupId })
    .from(member)
    .leftJoin(orgPlace, eq(orgPlace.memberId, member.id))
    .where(eq(member.id, memberId))
    .get();
  if (!row) return [];
  return [
    { kind: "member", id: memberId },
    ...(row.groupId ? [{ kind: "group" as const, id: row.groupId }] : []),
    { kind: "role", id: row.role },
  ];
}

/**
 * What the room's grants say for this member: the rows of the most specific
 * tier that has one, their rights added up; undefined when none concerns it,
 * so the room's own default stands (D-228).
 */
export function grantedRights(
  db: Database,
  channelId: string,
  memberId: string,
): Rights | undefined {
  const rows = db
    .select()
    .from(roomGrant)
    .where(eq(roomGrant.channelId, channelId))
    .all();
  if (rows.length === 0) return undefined;
  const subjects = subjectsOf(db, memberId);
  for (const tier of tiers) {
    const matching = rows.filter((row) =>
      subjects.some(
        (subject) =>
          subject.kind === tier &&
          row.subjectKind === tier &&
          row.subjectId === subject.id,
      ),
    );
    if (matching.length === 0) continue;
    const any = (key: "canView" | "canWrite" | "canUpload" | "canManage") =>
      matching.some((row) => row[key]);
    const view = any("canView");
    return {
      view,
      write: view && any("canWrite"),
      upload: view && any("canUpload"),
      manage: view && any("canManage"),
    };
  }
  return undefined;
}

export type GrantInput = GrantSubject & Rights;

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
          canView: grant.view,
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
    .where(and(eq(roomGrant.channelId, channelId)))
    .all()
    .map((row) => ({
      kind: row.subjectKind,
      id: row.subjectId,
      view: row.canView,
      write: row.canWrite,
      upload: row.canUpload,
      manage: row.canManage,
    }));
}
