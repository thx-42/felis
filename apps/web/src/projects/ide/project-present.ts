import type { ProjectAgentRights, SidebarMember } from "@felis/shared";
import { stillHere } from "../../app-views/present.ts";

/**
 * Who is in a project's conversation (D-141): every human, and the agents
 * with a right on the project; the others are not offered after @.
 */
export function presentInProject(
  members: readonly SidebarMember[],
  rights: ProjectAgentRights | undefined,
): SidebarMember[] {
  const given = new Set(
    (rights?.agents ?? [])
      .filter((entry) => entry.right !== "none")
      .map((entry) => entry.agentId),
  );
  return stillHere(members).filter(
    (member) =>
      member.kind === "human" ||
      (member.agentId !== undefined && given.has(member.agentId)),
  );
}
