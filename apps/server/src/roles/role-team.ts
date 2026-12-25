import { type Role, type RoleBook, teamOf } from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agentGroup, orgPlace, roleMember } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { setPlace } from "../org/org-store.ts";
import { handToChief } from "./hand-to-chief.ts";

export const agentsOf = (role: Role, book: RoleBook) =>
  role.memberIds.filter((id) =>
    book.members.some((one) => one.id === id && one.agent),
  );

/** Its agents take their seat together, the first as their chief. */
export function becomeTeam(
  db: Database,
  workspaceId: string,
  role: Role,
  book: RoleBook,
): void {
  const agents = agentsOf(role, book);
  if (agents.length === 0) {
    throw new AppError("INVALID_REQUEST", "api:errors.teamNeedsAgent");
  }
  for (const id of agents) {
    const other = teamOf(book, id);
    if (other) {
      throw new AppError("INVALID_REQUEST", "api:errors.roleAgentInTeam", {
        params: { team: other.name },
      });
    }
  }
  db.update(agentGroup)
    .set({
      team: true,
      managesAgents: false,
      chiefCreates: "ask",
      chiefUpdates: "ask",
      chiefDeletes: "ask",
    })
    .where(eq(agentGroup.id, role.id))
    .run();
  db.delete(roleMember)
    .where(
      and(eq(roleMember.roleId, role.id), inArray(roleMember.memberId, agents)),
    )
    .run();
  for (const id of agents) {
    setPlace(db, workspaceId, id, { reportsTo: null, groupId: role.id });
  }
}

/** Its agents keep the role and who they answer to, without a chief. */
export function becomePlainRole(
  db: Database,
  role: Role,
  book: RoleBook,
): void {
  const agents = agentsOf(role, book);
  handToChief(db, role);
  db.update(orgPlace)
    .set({ groupId: null })
    .where(eq(orgPlace.groupId, role.id))
    .run();
  for (const memberId of agents) {
    db.insert(roleMember).values({ roleId: role.id, memberId }).run();
  }
  db.update(agentGroup)
    .set({ team: false, locked: false, chiefMemberId: null })
    .where(eq(agentGroup.id, role.id))
    .run();
}
