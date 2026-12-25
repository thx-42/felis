import type { Org, OrgGroup, SidebarMember } from "@felis/shared";

export type Team = { group: OrgGroup; agents: SidebarMember[] };

export type TeamShape = {
  /** Agents outside any group whom someone answers to. */
  tops: SidebarMember[];
  /** Each group with its agents, its chief first. */
  teams: Team[];
  /** Agents with neither a group nor anyone under them. */
  loose: SidebarMember[];
};

/** A group's agents, its chief first. */
export function crewOf(
  members: readonly SidebarMember[],
  org: Org,
  group: OrgGroup,
): SidebarMember[] {
  const inside = new Set(
    org.places.flatMap((one) =>
      one.groupId === group.id ? [one.memberId] : [],
    ),
  );
  return members
    .filter((one) => inside.has(one.id))
    .sort(
      (left, right) =>
        Number(right.id === group.chiefMemberId) -
        Number(left.id === group.chiefMemberId),
    );
}

/** Whom an agent answers to; a group's chief for the whole group. */
export function bossOf(
  members: readonly SidebarMember[],
  org: Org,
  memberId: string | null,
): SidebarMember | undefined {
  const boss = org.places.find((one) => one.memberId === memberId)?.reportsTo;
  return members.find((one) => one.id === boss);
}

/** The team page's three parts: who leads, the groups, and the others (D-131). */
export function teamShape(
  members: readonly SidebarMember[],
  org: Org,
): TeamShape {
  const grouped = new Set(
    org.places.flatMap((one) => (one.groupId ? [one.memberId] : [])),
  );
  const followed = new Set(org.places.map((one) => one.reportsTo));
  const free = members.filter(
    (one) => one.kind === "agent" && !one.nascent && !grouped.has(one.id),
  );
  return {
    tops: free.filter((one) => followed.has(one.id)),
    teams: org.groups.map((group) => ({
      group,
      agents: crewOf(members, org, group),
    })),
    loose: free.filter((one) => !followed.has(one.id)),
  };
}
