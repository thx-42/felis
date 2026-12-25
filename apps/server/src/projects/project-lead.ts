import type { ProjectLead } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { openProjectThread } from "../chat/project-thread.ts";
import type { Database } from "../db/database.ts";
import {
  agentGroup,
  channel,
  member,
  projectAgentRight,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  agentOf,
  assertMayLend,
  setProjectAgentRight,
} from "./agent-rights.ts";
import { projectOf } from "./project-store.ts";

type Where = { workspaceId: string; projectId: string };
type Lead = ProjectLead["lead"];

/** The project's lead (D-168), null when none was chosen or its room never opened. */
export function projectLead(db: Database, where: Where): ProjectLead {
  const row = db
    .select({
      agent: channel.principalAgentMemberId,
      group: channel.principalGroupId,
    })
    .from(channel)
    .where(eq(channel.projectId, where.projectId))
    .get();
  if (row?.group) return { lead: { kind: "group", groupId: row.group } };
  if (row?.agent) return { lead: { kind: "agent", memberId: row.agent } };
  return { lead: null };
}

/** The member who will answer: the agent itself, or the group's chief. */
function answerer(db: Database, workspaceId: string, lead: NonNullable<Lead>) {
  if (lead.kind === "agent") {
    const row = db
      .select({ id: member.id, agentId: member.agentId })
      .from(member)
      .where(
        and(eq(member.id, lead.memberId), eq(member.workspaceId, workspaceId)),
      )
      .get();
    if (row?.agentId == null) {
      throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
    }
    return row.id;
  }
  const group = db
    .select({ chief: agentGroup.chiefMemberId })
    .from(agentGroup)
    .where(
      and(
        eq(agentGroup.id, lead.groupId),
        eq(agentGroup.workspaceId, workspaceId),
      ),
    )
    .get();
  if (!group)
    throw new AppError("NOT_FOUND", "projects:errors.leadGroupNotFound");
  return group.chief;
}

/**
 * A human chooses who answers in the project's conversation without being
 * mentioned (D-168). The agent, or the group's chief, may then change the
 * project: it gets `edit` if it had no right.
 */
export function setProjectLead(
  db: Database,
  input: Where & { userId: string; lead: Lead },
): ProjectLead {
  const { workspaceId, projectId, lead } = input;
  if (projectOf(db, workspaceId, projectId).state === "archived") {
    throw new AppError("PROJECT_ARCHIVED", "projects:errors.archived");
  }
  const who = lead ? answerer(db, workspaceId, lead) : null;
  const agentId = who ? agentOf(db, who) : null;
  if (agentId !== null) assertMayLend(db, input.userId, agentId);
  openProjectThread(db, input);
  db.update(channel)
    .set({
      principalAgentMemberId: lead?.kind === "agent" ? lead.memberId : null,
      principalGroupId: lead?.kind === "group" ? lead.groupId : null,
    })
    .where(eq(channel.projectId, projectId))
    .run();
  if (agentId !== null) giveEdit(db, { workspaceId, projectId, agentId });
  return projectLead(db, input);
}

function giveEdit(db: Database, input: Where & { agentId: string }): void {
  const has = db
    .select()
    .from(projectAgentRight)
    .where(
      and(
        eq(projectAgentRight.projectId, input.projectId),
        eq(projectAgentRight.agentId, input.agentId),
      ),
    )
    .get();
  if (!has) setProjectAgentRight(db, { ...input, right: "edit" });
}
