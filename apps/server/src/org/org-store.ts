import type { Org, SetPlace } from "@felis/shared";
import { and, asc, eq, ne } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agentGroup, member, orgPlace } from "../db/schema.ts";
import {
  checkNoLoop,
  groupUnknown,
  placeOf,
  putPlace,
  requireAgentSeat,
  requireGroup,
  requireTargetMember,
  toGroup,
} from "./org-rows.ts";

export { createGroup, deleteGroup, updateGroup } from "./org-groups.ts";
export { bossOf, chainAbove } from "./org-rows.ts";

/** The group the chief is leaving passes to its first remaining member. */
function handOverGroup(db: Database, groupId: string, leavingId: string) {
  const oldReportsTo = placeOf(db, leavingId)?.reportsToMemberId ?? null;
  const nextChief = db
    .select({ id: orgPlace.memberId })
    .from(orgPlace)
    .where(and(eq(orgPlace.groupId, groupId), ne(orgPlace.memberId, leavingId)))
    .orderBy(asc(orgPlace.memberId))
    .get()?.id;
  if (nextChief !== undefined) {
    db.update(orgPlace)
      .set({ reportsToMemberId: oldReportsTo })
      .where(eq(orgPlace.memberId, nextChief))
      .run();
    db.update(orgPlace)
      .set({ reportsToMemberId: nextChief })
      .where(
        and(
          eq(orgPlace.groupId, groupId),
          ne(orgPlace.memberId, nextChief),
          ne(orgPlace.memberId, leavingId),
        ),
      )
      .run();
  }
  db.update(agentGroup)
    .set({ chiefMemberId: nextChief ?? null })
    .where(eq(agentGroup.id, groupId))
    .run();
}

function leaveOldGroup(db: Database, memberId: string, next: string | null) {
  const old = placeOf(db, memberId)?.groupId ?? null;
  if (old === null || old === next) return;
  const chief = db
    .select({ id: agentGroup.chiefMemberId })
    .from(agentGroup)
    .where(eq(agentGroup.id, old))
    .get()?.id;
  if (chief === memberId) handOverGroup(db, old, memberId);
}

export function readOrg(db: Database, workspaceId: string): Org {
  const groups = db
    .select()
    .from(agentGroup)
    .where(
      and(eq(agentGroup.workspaceId, workspaceId), eq(agentGroup.team, true)),
    )
    .orderBy(asc(agentGroup.position), asc(agentGroup.id))
    .all()
    .map(toGroup);
  const places = db
    .select({
      memberId: orgPlace.memberId,
      reportsTo: orgPlace.reportsToMemberId,
      groupId: orgPlace.groupId,
    })
    .from(orgPlace)
    .innerJoin(member, eq(member.id, orgPlace.memberId))
    .where(eq(member.workspaceId, workspaceId))
    .orderBy(asc(orgPlace.memberId))
    .all();
  return { groups, places };
}

/**
 * Puts an agent under a member, in a group (under its chief, or as the chief
 * of an empty one), or nowhere (D-131).
 */
export function setPlace(
  db: Database,
  workspaceId: string,
  memberId: string,
  input: SetPlace,
): void {
  db.transaction(() => {
    requireAgentSeat(db, workspaceId, memberId);
    if (input.reportsTo !== null) {
      requireTargetMember(db, workspaceId, memberId, input.reportsTo);
    }
    const group =
      input.groupId === null
        ? undefined
        : requireGroup(db, workspaceId, input.groupId);
    // A plain role has no place in the chart: it is given, not sat in.
    if (group?.team === false) throw groupUnknown();
    leaveOldGroup(db, memberId, input.groupId);
    let reportsTo = input.reportsTo;
    if (group?.chiefMemberId === null) {
      db.update(agentGroup)
        .set({ chiefMemberId: memberId })
        .where(eq(agentGroup.id, group.id))
        .run();
    } else if (group && group.chiefMemberId !== memberId) {
      reportsTo = group.chiefMemberId;
    }
    checkNoLoop(db, memberId, reportsTo);
    if (reportsTo === null && input.groupId === null) {
      db.delete(orgPlace).where(eq(orgPlace.memberId, memberId)).run();
      return;
    }
    putPlace(db, memberId, reportsTo, input.groupId);
  });
}

/** Whom an agent may reach on its own: null when it has no place (free). */
export function reachOf(db: Database, memberId: string): string[] | null {
  const place = placeOf(db, memberId);
  const reports = db
    .select({ id: orgPlace.memberId })
    .from(orgPlace)
    .where(eq(orgPlace.reportsToMemberId, memberId))
    .all();
  if (place === undefined && reports.length === 0) return null;
  const peers = place?.groupId
    ? db
        .select({ id: orgPlace.memberId })
        .from(orgPlace)
        .where(eq(orgPlace.groupId, place.groupId))
        .all()
    : [];
  const all = [
    place?.reportsToMemberId,
    ...reports.map((row) => row.id),
    ...peers.map((row) => row.id),
  ];
  return [
    ...new Set(
      all.filter(
        (id): id is string => typeof id === "string" && id !== memberId,
      ),
    ),
  ];
}
