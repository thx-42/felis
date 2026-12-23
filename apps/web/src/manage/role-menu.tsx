import type { SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import type { CheckEntry, MenuEntry } from "../app-views/menu.tsx";
import { RoleDot } from "./parts.tsx";
import { type People, useChangeRoles, usePeople } from "./queries.ts";
import { giving, refusalText, type T } from "./refusal.ts";

/** The roles a member holds, and those one may give them (D-244). */
export function roleEntries(
  t: T,
  people: People,
  member: Pick<SidebarMember, "id" | "displayName">,
  onGive: (roleId: string, held: boolean) => void,
): CheckEntry[] {
  const { book, self } = people;
  return book.roles.flatMap((role) => {
    const checked = role.memberIds.includes(member.id);
    const { refusal, leaves } = giving(book, {
      actor: self,
      target: member.id,
      role,
    });
    if (refusal && !checked) return [];
    return [
      {
        id: role.id,
        label: role.name,
        dot: <RoleDot color={role.color} />,
        checked,
        disabled: refusal !== undefined,
        hint: refusal
          ? refusalText(t, refusal, member.displayName)
          : leaves && t("leaves", { team: leaves.name }),
        onSelect: () => onGive(role.id, !checked),
      },
    ];
  });
}

/** « Roles › » on a member's menu; nothing when there is none to show. */
export function useRoleMenu(
  workspaceId: string | undefined,
  member: Pick<SidebarMember, "id" | "displayName">,
): { entries: MenuEntry[]; error: unknown } {
  const { t } = useTranslation("manage");
  const people = usePeople(workspaceId);
  const change = useChangeRoles(workspaceId ?? "");
  if (!people) return { entries: [], error: change.error };
  const entries = roleEntries(t, people, member, (roleId, held) =>
    change.mutate({
      kind: held ? "give" : "take",
      roleId,
      memberId: member.id,
    }),
  );
  return {
    entries:
      entries.length > 0 ? [{ label: t("sections.roles"), entries }] : [],
    error: change.error,
  };
}
