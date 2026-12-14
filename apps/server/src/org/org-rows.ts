import type { OrgGroup } from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agentGroup, member, orgPlace } from "../db/schema.ts";
import { AppError } from "../errors.ts";

export type GroupRow = typeof agentGroup.$inferSelect;
type PlaceRow = typeof orgPlace.$inferSelect;

export const memberUnknown = () =>
  new AppError("NOT_FOUND", "api:errors.orgMemberUnknown");
export const loopRefused = () =>
  new AppError("INVALID_REQUEST", "api:errors.orgLoop");
export const groupUnknown = () =>
  new AppError("NOT_FOUND", "api:errors.orgGroupUnknown");
export const chiefNotInGroup = () =>
  new AppError("INVALID_REQUEST", "api:errors.orgChiefNotInGroup");

export const toGroup = (row: GroupRow): OrgGroup => ({
  id: row.id,
  name: row.name,
  color: row.color,
  chiefMemberId: row.chiefMemberId,
  position: row.position,
});

export function placeOf(db: Database, memberId: string): PlaceRow | undefined {
  return db
    .select()
    .from(orgPlace)
    .where(eq(orgPlace.memberId, memberId))
    .get();
}

export function requireGroup(
  db: Database,
  workspaceId: string,
  groupId: string,
): GroupRow {
  const row = db
    .select()
    .from(agentGroup)
    .where(
      and(eq(agentGroup.id, groupId), eq(agentGroup.workspaceId, workspaceId)),
    )
    .get();
  if (!row) throw groupUnknown();
  return row;
}

/** An agent's seat in the workspace; a human has no place to set. */
export function requireAgentSeat(
  db: Database,
  workspaceId: string,
  memberId: string,
): void {
  const row = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.id, memberId),
        eq(member.workspaceId, workspaceId),
        isNotNull(member.agentId),
      ),
    )
    .get();
  if (!row) throw memberUnknown();
}

/** Whom a seat may answer to: another member of the same workspace. */
export function requireTargetMember(
  db: Database,
  workspaceId: string,
  selfId: string,
  targetId: string,
): void {
  if (targetId === selfId) throw memberUnknown();
  const row = db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.id, targetId), eq(member.workspaceId, workspaceId)))
    .get();
  if (!row) throw memberUnknown();
}

/** Whom the member answers to, or null. */
export function bossOf(db: Database, memberId: string): string | null {
  return placeOf(db, memberId)?.reportsToMemberId ?? null;
}

/** The members above, from its boss upward; stops on a loop, 32 at most. */
export function chainAbove(db: Database, memberId: string): string[] {
  const chain: string[] = [];
  const seen = new Set([memberId]);
  let next = bossOf(db, memberId);
  while (next !== null && !seen.has(next) && chain.length < 32) {
    seen.add(next);
    chain.push(next);
    next = bossOf(db, next);
  }
  return chain;
}

export function checkNoLoop(
  db: Database,
  memberId: string,
  reportsTo: string | null,
): void {
  if (reportsTo === null) return;
  if (reportsTo === memberId || chainAbove(db, reportsTo).includes(memberId)) {
    throw loopRefused();
  }
}

export function putPlace(
  db: Database,
  memberId: string,
  reportsTo: string | null,
  groupId: string | null,
): void {
  db.insert(orgPlace)
    .values({ memberId, reportsToMemberId: reportsTo, groupId })
    .onConflictDoUpdate({
      target: orgPlace.memberId,
      set: { reportsToMemberId: reportsTo, groupId },
    })
    .run();
}
