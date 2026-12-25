import {
  type CreateRole,
  type CreateTeam,
  editsRole,
  forThemOfPreset,
  hasRight,
  isOwner,
  type MoveRole,
  type Role,
  type RoleBook,
  rankOf,
  refusalToGive,
  type SetPlace,
  teamOf,
  type UpdateGroup,
  type UpdateRole,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agentGroup, roleMember } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { createGroup, deleteGroup, updateGroup } from "../org/org-groups.ts";
import { setPlace } from "../org/org-store.ts";
import { readRoleBook } from "./role-book.ts";
import { assertMayLetManage, forThemToSet } from "./role-for-them.ts";
import { agentsOf, becomePlainRole, becomeTeam } from "./role-team.ts";

/** Who acts on the roles of a workspace: a member, human or agent. */
export type Actor = { db: Database; workspaceId: string; memberId: string };

const roleIn = (book: RoleBook, id: string): Role => {
  const found = book.roles.find((role) => role.id === id);
  if (!found) throw new AppError("NOT_FOUND", "api:errors.roleUnknown");
  return found;
};

const lockedError = (team: string) =>
  new AppError("TEAM_LOCKED", "api:errors.teamLocked", { params: { team } });

/** The role, if the actor stands above it and no lock holds it. */
function editable({ db, workspaceId, memberId }: Actor, roleId: string) {
  const book = readRoleBook(db, workspaceId);
  const role = roleIn(book, roleId);
  if (!editsRole(book, memberId, role)) {
    throw new AppError("FORBIDDEN", "api:errors.roleNotBelow");
  }
  if (role.locked) throw lockedError(role.name);
  return { book, role };
}

const assertRight = (book: RoleBook, memberId: string) => {
  if (!hasRight(book, memberId, "roles")) {
    throw new AppError("FORBIDDEN", "api:errors.roleRightMissing");
  }
};

/** Refused with the reason the screens show too. */
function assertMayGive(actor: Actor, target: string, roleId: string) {
  const book = readRoleBook(actor.db, actor.workspaceId);
  const role = roleIn(book, roleId);
  if (!book.members.some((one) => one.id === target)) {
    throw new AppError("NOT_FOUND", "api:errors.orgMemberUnknown");
  }
  const refusal = refusalToGive(book, {
    actor: actor.memberId,
    target,
    role,
  });
  if (refusal?.reason === "teamLocked") throw lockedError(refusal.team);
  if (refusal?.reason === "roleLocked") throw lockedError(role.name);
  if (refusal) throw new AppError("FORBIDDEN", "api:errors.roleNotGiven");
  return { book, role };
}

/** A team never loses its last agent: it would be left without a chief. */
function assertNotAlone(book: RoleBook, target: string, nextId: string | null) {
  const team = teamOf(book, target);
  if (!team || team.id === nextId) return;
  if (agentsOf(team, book).length > 1) return;
  throw new AppError("INVALID_REQUEST", "api:errors.teamNeedsChief", {
    params: { team: team.name },
  });
}

const isAgent = (book: RoleBook, id: string) =>
  book.members.some((one) => one.id === id && one.agent);

export function giveRole(actor: Actor, target: string, roleId: string): void {
  const { db, workspaceId } = actor;
  const { book, role } = assertMayGive(actor, target, roleId);
  if (role.memberIds.includes(target)) return;
  if (role.team && isAgent(book, target)) {
    assertNotAlone(book, target, roleId);
    setPlace(db, workspaceId, target, { reportsTo: null, groupId: roleId });
    return;
  }
  db.insert(roleMember).values({ roleId, memberId: target }).run();
}

export function takeRole(actor: Actor, target: string, roleId: string): void {
  const { db, workspaceId } = actor;
  const { book, role } = assertMayGive(actor, target, roleId);
  if (!role.memberIds.includes(target)) return;
  if (role.team && isAgent(book, target)) {
    assertNotAlone(book, target, null);
    setPlace(db, workspaceId, target, { reportsTo: null, groupId: null });
    return;
  }
  db.delete(roleMember)
    .where(and(eq(roleMember.roleId, roleId), eq(roleMember.memberId, target)))
    .run();
}

/** A new role, the lowest, with nothing but its members. */
export function createRole(actor: Actor, input: CreateRole): string {
  const { db, workspaceId, memberId } = actor;
  const forThem = forThemOfPreset(input.preset ?? "family");
  return db.transaction(() => {
    const book = readRoleBook(db, workspaceId);
    assertRight(book, memberId);
    assertMayLetManage(book, memberId, undefined, forThem);
    const { id } = createGroup(db, workspaceId, {
      name: input.name,
      color: input.color,
    });
    db.update(agentGroup)
      .set({ team: false, forThem })
      .where(eq(agentGroup.id, id))
      .run();
    for (const target of new Set(input.memberIds)) giveRole(actor, target, id);
    return id;
  });
}

/** Nobody but the owner opens or closes a lock, and no agent ever does. */
function setLock(actor: Actor, roleId: string, locked: boolean) {
  const book = readRoleBook(actor.db, actor.workspaceId);
  const role = roleIn(book, roleId);
  if (!isOwner(book, actor.memberId)) {
    throw new AppError("FORBIDDEN", "api:errors.teamLockOwnerOnly");
  }
  if (!role.team) {
    throw new AppError("INVALID_REQUEST", "api:errors.roleNotTeam");
  }
  actor.db
    .update(agentGroup)
    .set({ locked })
    .where(eq(agentGroup.id, roleId))
    .run();
}

/** One gives no right one does not have, nor takes one away. */
function rightsToSet(
  book: RoleBook,
  memberId: string,
  role: Role,
  rights: NonNullable<UpdateRole["rights"]>,
) {
  for (const key of ["workspace", "agents", "roles", "rooms"] as const) {
    const changes =
      rights[key] !== undefined && rights[key] !== role.rights[key];
    if (changes && !hasRight(book, memberId, key)) {
      throw new AppError("FORBIDDEN", "api:errors.roleRightNotHeld");
    }
  }
  return {
    ...(rights.workspace !== undefined && {
      managesWorkspace: rights.workspace,
    }),
    ...(rights.agents !== undefined && { managesAgents: rights.agents }),
    ...(rights.roles !== undefined && { managesRoles: rights.roles }),
    ...(rights.rooms !== undefined && { managesRooms: rights.rooms }),
  };
}

function changeRole(actor: Actor, roleId: string, input: UpdateRole): void {
  const { db, workspaceId, memberId } = actor;
  const { locked: _, team, rights, chiefMay, forThem, ...look } = input;
  const { book, role } = editable(actor, roleId);
  if (chiefMay && !hasRight(book, memberId, "agents")) {
    throw new AppError("FORBIDDEN", "api:errors.roleRightNotHeld");
  }
  if (team === true && !role.team) becomeTeam(db, workspaceId, role, book);
  if (team === false && role.team) becomePlainRole(db, role, book);
  updateGroup(db, workspaceId, roleId, look);
  const values = {
    ...(rights && rightsToSet(book, memberId, role, rights)),
    ...(chiefMay?.create && { chiefCreates: chiefMay.create }),
    ...(chiefMay?.update && { chiefUpdates: chiefMay.update }),
    ...(chiefMay?.delete && { chiefDeletes: chiefMay.delete }),
    ...(forThem && { forThem: forThemToSet(book, memberId, role, forThem) }),
  };
  if (Object.keys(values).length === 0) return;
  db.update(agentGroup).set(values).where(eq(agentGroup.id, roleId)).run();
}

/** Opened first and locked last, so that both go with other changes. */
export function updateRole(
  actor: Actor,
  roleId: string,
  input: UpdateRole,
): void {
  const { locked } = input;
  const others = Object.keys(input).some((key) => key !== "locked");
  actor.db.transaction(() => {
    if (locked === false) setLock(actor, roleId, false);
    if (others) changeRole(actor, roleId, input);
    if (locked === true) setLock(actor, roleId, true);
  });
}

/** Just above another role, or last; never up to one's own rank. */
export function moveRole(
  actor: Actor,
  roleId: string,
  { beforeId }: MoveRole,
): void {
  const { db, memberId } = actor;
  db.transaction(() => {
    const { book } = editable(actor, roleId);
    const rest = book.roles.filter((role) => role.id !== roleId);
    const at =
      beforeId === null
        ? rest.length
        : rest.findIndex((role) => role.id === beforeId);
    if (at === -1) throw new AppError("NOT_FOUND", "api:errors.roleUnknown");
    const highest = rankOf(book, memberId);
    if (!isOwner(book, memberId) && at <= highest) {
      throw new AppError("FORBIDDEN", "api:errors.roleNotBelow");
    }
    const ids = rest.map((role) => role.id);
    ids.splice(at, 0, roleId);
    for (const [position, id] of ids.entries()) {
      db.update(agentGroup)
        .set({ position })
        .where(eq(agentGroup.id, id))
        .run();
    }
  });
}

/** Its members stay in the workspace; what it opened to them closes. */
export function deleteRole(actor: Actor, roleId: string): void {
  editable(actor, roleId);
  deleteGroup(actor.db, actor.workspaceId, roleId);
}

/**
 * Moves an agent in the org chart (D-131): changing its team is giving a role,
 * or taking one; changing whom it answers to asks to manage roles.
 */
export function placeAgent(
  actor: Actor,
  memberId: string,
  input: SetPlace,
): void {
  const { db, workspaceId } = actor;
  const book = readRoleBook(db, workspaceId);
  const old = teamOf(book, memberId);
  if (old?.locked) throw lockedError(old.name);
  if (input.groupId !== null && input.groupId !== old?.id) {
    assertMayGive(actor, memberId, input.groupId);
  } else if (input.groupId === null && old) {
    assertMayGive(actor, memberId, old.id);
  } else {
    assertRight(book, actor.memberId);
    const below =
      actor.memberId !== memberId &&
      rankOf(book, memberId) > rankOf(book, actor.memberId);
    if (!isOwner(book, actor.memberId) && !below) {
      throw new AppError("FORBIDDEN", "api:errors.roleNotBelow");
    }
  }
  assertNotAlone(book, memberId, input.groupId);
  setPlace(db, workspaceId, memberId, input);
}

/** A new team, made from the org chart: its first agent is its chief. */
export function createTeam(actor: Actor, input: CreateTeam): void {
  const { db, workspaceId, memberId } = actor;
  const { memberIds, ...look } = input;
  db.transaction(() => {
    assertRight(readRoleBook(db, workspaceId), memberId);
    const { id } = createGroup(db, workspaceId, look);
    for (const target of new Set(memberIds)) {
      placeAgent(actor, target, { reportsTo: null, groupId: id });
    }
  });
}

/** A team's name, colour or chief, or the whole team elsewhere in the chart. */
export function updateTeam(
  actor: Actor,
  teamId: string,
  input: UpdateGroup,
): void {
  editable(actor, teamId);
  updateGroup(actor.db, actor.workspaceId, teamId, input);
}
