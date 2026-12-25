import type {
  CardAssignee,
  GoalDetail,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useOrg } from "../org/org-queries.ts";
import type { SelectOption } from "../ui/select.tsx";
import { memberHue } from "./goal-bits.tsx";
import { rootPart } from "./goal-state.ts";

export type InChargeOption = SelectOption & {
  hue: number;
  /** Whose face goes with the name: the agent, or the group's chief. */
  face: SidebarMember;
};

/** `member:<id>` or `group:<id>`, as the choices name them. */
export function assigneeOf(inCharge: string): CardAssignee | undefined {
  const [kind, id] = inCharge.split(":");
  if (!id) return undefined;
  return kind === "group"
    ? { kind: "group", groupId: id }
    : { kind: "member", memberId: id };
}

export const inChargeOf = (goal: GoalDetail) =>
  goal.groupId ? `group:${goal.groupId}` : `member:${rootPart(goal).memberId}`;

/** Who may take a goal: every working agent, and the groups with a chief. */
function inChargeOptions(
  members: readonly SidebarMember[],
  groups: readonly OrgGroup[],
): InChargeOption[] {
  const named = (id: string | null) => members.find((one) => one.id === id);
  return [
    ...stillHere(members)
      .filter((one) => one.kind === "agent" && !one.nascent)
      .map((one) => ({
        id: `member:${one.id}`,
        label: one.displayName,
        ...(one.title && { hint: one.title }),
        icon: <MemberAvatar member={one} size={36} />,
        hue: memberHue(one),
        face: one,
      })),
    ...groups.flatMap((group) => {
      const chief = named(group.chiefMemberId);
      return chief
        ? [
            {
              id: `group:${group.id}`,
              label: group.name,
              hint: chief.displayName,
              icon: <MemberAvatar member={chief} size={36} />,
              hue: memberHue(chief),
              face: chief,
            },
          ]
        : [];
    }),
  ];
}

/** The people of a space, and who among them may take a goal. */
export function useGoalPeople(workspaceId: string) {
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  return { members, groups, options: inChargeOptions(members, groups) };
}
