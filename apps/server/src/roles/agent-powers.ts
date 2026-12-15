import {
  type ChiefPower,
  hasRight,
  isOwner,
  ledTeam,
  lockedTeamOf,
  managesAgent,
  type Role,
  type RoleBook,
  refusalToGive,
} from "@felis/shared";
import type { Database } from "../db/database.ts";
import { readRoleBook } from "./role-book.ts";

export type ManagingKind = "create" | "update" | "delete";

/** What the roles say of one agent acting on another (D-244). */
export type Standing = {
  /** The target's team is locked: nobody changes it. */
  locked: boolean;
  /** A role of the actor manages agents, and the target stands below. */
  manages: boolean;
  /** What the human lets the actor do as the chief of the target's team. */
  asChief: ChiefPower;
};

/** The unlocked team an agent is the chief of. */
export const teamLedBy = (book: RoleBook, memberId: string): Role | undefined =>
  book.roles.find(
    (role) => role.team && !role.locked && role.chiefMemberId === memberId,
  );

/** Where the actor stands to act on an agent, or to create one (no target). */
export function standingOf(
  db: Database,
  workspaceId: string,
  input: { actor: string; target?: string | undefined; kind: ManagingKind },
): Standing {
  const { actor, target, kind } = input;
  const book = readRoleBook(db, workspaceId);
  if (target === undefined) {
    return {
      locked: false,
      manages: hasRight(book, actor, "agents"),
      asChief: teamLedBy(book, actor)?.chiefMay[kind] ?? "no",
    };
  }
  return {
    locked: lockedTeamOf(book, target) !== undefined,
    manages: managesAgent(book, actor, target),
    asChief: ledTeam(book, actor, target)?.chiefMay[kind] ?? "no",
  };
}

/** The tools on other agents and on roles this agent has a use for. */
export function managingTools(
  db: Database,
  workspaceId: string,
  memberId: string,
): { agents: boolean; roles: boolean } {
  const book = readRoleBook(db, workspaceId);
  const may = teamLedBy(book, memberId)?.chiefMay;
  const leads = may !== undefined && Object.values(may).some((p) => p !== "no");
  return {
    agents: leads || hasRight(book, memberId, "agents"),
    roles: !isOwner(book, memberId) && hasRight(book, memberId, "roles"),
  };
}

/** Whether the roles let the actor give this role to the target, or take it. */
export const mayGiveRole = (
  db: Database,
  workspaceId: string,
  input: { actor: string; target: string; roleId: string },
): boolean => {
  const book = readRoleBook(db, workspaceId);
  const role = book.roles.find((one) => one.id === input.roleId);
  return role !== undefined && !refusalToGive(book, { ...input, role });
};
