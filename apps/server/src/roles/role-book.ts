import {
  defaultForThem,
  forThemSchema,
  type Role,
  type RoleBook,
} from "@felis/shared";
import { and, asc, eq, isNotNull, isNull, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  agent,
  agentGroup,
  member,
  orgPlace,
  roleMember,
} from "../db/schema.ts";

type Row = typeof agentGroup.$inferSelect;

const toRole = (row: Row, memberIds: string[]): Role => ({
  id: row.id,
  name: row.name,
  color: row.color,
  team: row.team,
  locked: row.team && row.locked,
  chiefMemberId: row.chiefMemberId,
  rights: {
    workspace: row.managesWorkspace,
    agents: row.managesAgents && !row.team,
    roles: row.managesRoles,
    rooms: row.managesRooms,
  },
  chiefMay: {
    create: row.chiefCreates,
    update: row.chiefUpdates,
    delete: row.chiefDeletes,
  },
  // Saved before roles said anything, or no longer valid: the default.
  forThem: forThemSchema.safeParse(row.forThem).data ?? defaultForThem,
  memberIds,
});

/** Who holds which role: what was given, and a team's agents by their seat. */
function holders(db: Database, workspaceId: string) {
  const given = db
    .select({ roleId: roleMember.roleId, memberId: roleMember.memberId })
    .from(roleMember)
    .innerJoin(member, eq(member.id, roleMember.memberId))
    .where(eq(member.workspaceId, workspaceId))
    .all();
  const seated = db
    .select({ roleId: orgPlace.groupId, memberId: orgPlace.memberId })
    .from(orgPlace)
    .innerJoin(member, eq(member.id, orgPlace.memberId))
    .where(
      and(eq(member.workspaceId, workspaceId), isNotNull(orgPlace.groupId)),
    )
    .all();
  return [...given, ...seated];
}

/** The workspace's roles, the highest first, and everyone there (D-244). */
export function readRoleBook(db: Database, workspaceId: string): RoleBook {
  const held = holders(db, workspaceId);
  const roles = db
    .select()
    .from(agentGroup)
    .where(eq(agentGroup.workspaceId, workspaceId))
    .orderBy(asc(agentGroup.position), asc(agentGroup.id))
    .all()
    .map((row) =>
      toRole(
        row,
        held
          .filter((one) => one.roleId === row.id)
          .map((one) => one.memberId)
          .sort(),
      ),
    );
  const members = db
    .select({ id: member.id, role: member.role, agentId: member.agentId })
    .from(member)
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(member.workspaceId, workspaceId),
        or(isNull(member.agentId), isNull(agent.retiredAt)),
      ),
    )
    .orderBy(asc(member.id))
    .all()
    .map((row) => ({
      id: row.id,
      owner: row.role === "owner",
      agent: row.agentId !== null,
    }));
  return { roles, members };
}

/** The roles one member holds: their ids. */
export function roleIdsOf(db: Database, memberId: string): string[] {
  const given = db
    .select({ id: roleMember.roleId })
    .from(roleMember)
    .where(eq(roleMember.memberId, memberId))
    .all();
  const seat = db
    .select({ id: orgPlace.groupId })
    .from(orgPlace)
    .where(eq(orgPlace.memberId, memberId))
    .get();
  return [...given.map((row) => row.id), ...(seat?.id ? [seat.id] : [])];
}

/** Whether one of the member's roles manages every room. */
export function managesRooms(db: Database, memberId: string): boolean {
  return roleIdsOf(db, memberId).some(
    (id) =>
      db
        .select({ rooms: agentGroup.managesRooms })
        .from(agentGroup)
        .where(eq(agentGroup.id, id))
        .get()?.rooms === true,
  );
}
