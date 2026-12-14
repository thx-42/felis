import {
  type Role,
  type RoleBook,
  type RoleRight,
  roleRights,
} from "./role.ts";

/**
 * Who stands above whom, and what that allows (D-244). The server decides with
 * these, and the screens show with them: one set of rules, never two.
 */

/** Why a role cannot be given or taken; `team` names the team in the way. */
export type RoleRefusal =
  | { reason: "teamLocked"; team: string }
  | { reason: "roleLocked" }
  | { reason: "noRight" }
  | { reason: "self" }
  | { reason: "roleNotBelow" }
  | { reason: "memberNotBelow" }
  | { reason: "rightNotHeld" }
  | { reason: "teamNotBelow"; team: string };

const memberIn = (book: RoleBook, id: string) =>
  book.members.find((one) => one.id === id);

export const isOwner = (book: RoleBook, id: string): boolean =>
  memberIn(book, id)?.owner === true;

export const rolesOf = (book: RoleBook, id: string): Role[] =>
  book.roles.filter((role) => role.memberIds.includes(id));

/** Of the highest role: 0 at the top, -1 for the owner, last without a role. */
export function rankOf(book: RoleBook, id: string): number {
  if (isOwner(book, id)) return -1;
  const found = book.roles.findIndex((role) => role.memberIds.includes(id));
  return found === -1 ? book.roles.length : found;
}

export const roleRank = (book: RoleBook, roleId: string): number =>
  book.roles.findIndex((role) => role.id === roleId);

export const hasRight = (
  book: RoleBook,
  id: string,
  right: RoleRight,
): boolean =>
  isOwner(book, id) || rolesOf(book, id).some((role) => role.rights[right]);

/** An agent has one team at most; a human's teams bind nobody. */
export const teamOf = (book: RoleBook, id: string): Role | undefined =>
  memberIn(book, id)?.agent === true
    ? rolesOf(book, id).find((role) => role.team)
    : undefined;

/** The locked team an agent is in: nobody may change it there. */
export function lockedTeamOf(book: RoleBook, id: string): Role | undefined {
  const team = teamOf(book, id);
  return team?.locked === true ? team : undefined;
}

/** Whether the actor stands above a role and manages roles; a lock aside. */
export const editsRole = (book: RoleBook, actor: string, role: Role): boolean =>
  isOwner(book, actor) ||
  (hasRight(book, actor, "roles") &&
    rankOf(book, actor) < roleRank(book, role.id));

/** Why the actor may not give this role to the target, nor take it away. */
export function refusalToGive(
  book: RoleBook,
  input: { actor: string; target: string; role: Role },
): RoleRefusal | undefined {
  const { actor, target, role } = input;
  const held = lockedTeamOf(book, target);
  if (role.locked) return { reason: "roleLocked" };
  if (held) return { reason: "teamLocked", team: held.name };
  if (isOwner(book, actor)) return undefined;
  if (!hasRight(book, actor, "roles")) return { reason: "noRight" };
  if (actor === target) return { reason: "self" };
  const rank = rankOf(book, actor);
  if (rank >= roleRank(book, role.id)) return { reason: "roleNotBelow" };
  if (rankOf(book, target) <= rank) return { reason: "memberNotBelow" };
  if (roleRights.some((key) => role.rights[key] && !hasRight(book, actor, key)))
    return { reason: "rightNotHeld" };
  const old = teamOf(book, target);
  const leaves = role.team && old !== undefined && old.id !== role.id;
  return leaves && !editsRole(book, actor, old)
    ? { reason: "teamNotBelow", team: old.name }
    : undefined;
}

/** The team the actor leads and the target is in, when that gives it a say. */
export function ledTeam(
  book: RoleBook,
  actor: string,
  target: string,
): Role | undefined {
  const team = teamOf(book, target);
  const leads = team?.chiefMemberId === actor && actor !== target;
  if (!team || !leads || team.locked) return undefined;
  return rankOf(book, target) >= rankOf(book, actor) ? team : undefined;
}

/** Whether the actor manages agents, and this one stands below. */
export const managesAgent = (
  book: RoleBook,
  actor: string,
  target: string,
): boolean =>
  actor !== target &&
  lockedTeamOf(book, target) === undefined &&
  hasRight(book, actor, "agents") &&
  rankOf(book, target) > rankOf(book, actor);
