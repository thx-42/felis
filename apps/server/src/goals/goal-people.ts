import type { CardAssignee } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { type BoardWhere, groupOf } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { agent, agentGroup, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { memberByHandle } from "../proactive/nodes/member-lookup.ts";

/** Who takes a goal on: an agent, or a group's chief for the group. */
export type InCharge = { memberId: string; groupId: string | null };

const groupPrefix = "group:";

/** A working agent of the workspace, or an error that says what to do. */
export function requireAgent(
  db: Database,
  workspaceId: string,
  memberId: string,
): void {
  const row = db
    .select({ id: member.id })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(member.id, memberId),
        eq(member.workspaceId, workspaceId),
        isNull(agent.retiredAt),
      ),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "goals:errors.noAgent");
}

/** What a human picked: an agent, or a group that has a chief. */
export function inChargeOf(
  db: Database,
  workspaceId: string,
  assignee: CardAssignee,
): InCharge {
  if (assignee.kind === "member") {
    requireAgent(db, workspaceId, assignee.memberId);
    return { memberId: assignee.memberId, groupId: null };
  }
  const group = db
    .select({ chief: agentGroup.chiefMemberId })
    .from(agentGroup)
    .where(
      and(
        eq(agentGroup.id, assignee.groupId),
        eq(agentGroup.workspaceId, workspaceId),
        eq(agentGroup.team, true),
      ),
    )
    .get();
  if (!group?.chief)
    throw new AppError("INVALID_REQUEST", "goals:errors.noChief");
  requireAgent(db, workspaceId, group.chief);
  return { memberId: group.chief, groupId: assignee.groupId };
}

/** What an agent wrote: « me », « @handle » or « group:Name ». */
export function inChargeNamed(
  where: BoardWhere,
  raw: string | undefined,
): InCharge {
  const name = raw?.trim() ?? "me";
  if (name === "me") return { memberId: where.agentMemberId, groupId: null };
  if (name.startsWith(groupPrefix)) {
    const group = groupOf(where, name.slice(groupPrefix.length));
    return inChargeOf(where.db, where.workspaceId, {
      kind: "group",
      groupId: group.id,
    });
  }
  const { id } = memberByHandle(
    where.db,
    where.workspaceId,
    name.replace(/^@/, ""),
    "agent",
  );
  return inChargeOf(where.db, where.workspaceId, {
    kind: "member",
    memberId: id,
  });
}

/** Whether the agent is the chief of a group of the workspace. */
export function leadsGroup(db: Database, memberId: string): boolean {
  return (
    db
      .select({ id: agentGroup.id })
      .from(agentGroup)
      .where(eq(agentGroup.chiefMemberId, memberId))
      .get() !== undefined
  );
}
