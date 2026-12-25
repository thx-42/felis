import { isOwner, rolesOf, type SidebarMember } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useDmSender } from "../dms/use-dm-sender.ts";
import { Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { networkName } from "../settings/gateway/helpers.ts";
import { RoleDot } from "./parts.tsx";
import type { People, useChangeRoles } from "./queries.ts";
import { roleEntries } from "./role-menu.tsx";

type RowProps = {
  workspaceId: string;
  people: People;
  member: SidebarMember;
  change: ReturnType<typeof useChangeRoles>;
  onProfile: () => void;
  onNewCode: (() => void) | undefined;
};

/** What one does with a member, besides their roles. */
function useMemberEntries({
  workspaceId,
  people,
  member,
  onProfile,
  onNewCode,
}: RowProps) {
  const { t } = useTranslation(["rooms", "manage"]);
  const navigate = useNavigate();
  const { error, sendDm } = useDmSender(workspaceId, () => undefined);
  const { agentId } = member;
  const profile = { label: t("rooms:memberRow.profile"), onSelect: onProfile };
  const entries: MenuEntry[] =
    agentId === undefined || member.theirs || member.id === people.self
      ? [profile]
      : [
          profile,
          {
            label: t("rooms:memberRow.dm"),
            onSelect: () => void sendDm(agentId),
          },
          {
            label: t("rooms:memberRow.settings"),
            onSelect: () =>
              void navigate({ to: "/agents/$agentId", params: { agentId } }),
          },
        ];
  const withCode =
    member.noAccount === true && onNewCode !== undefined
      ? [
          ...entries,
          { label: t("manage:members.newCode"), onSelect: onNewCode },
        ]
      : entries;
  return { entries: withCode, error };
}

/** One member in the list: face, name, networks, roles and what one may do. */
export function MemberLine(props: RowProps) {
  const { people, member, change } = props;
  const { t } = useTranslation(["manage", "rooms"]);
  const { book } = people;
  const { entries, error } = useMemberEntries(props);
  const roles = roleEntries(t, people, member, (roleId, held) =>
    change.mutate({
      kind: held ? "give" : "take",
      roleId,
      memberId: member.id,
    }),
  );
  const kind = isOwner(book, member.id)
    ? t("manage:roles.owner")
    : t(member.kind === "agent" ? "rooms:org.agent" : "rooms:org.human");
  const name = member.displayName;
  const hint = [
    kind,
    ...(member.networks ?? []).map(networkName),
    member.noAccount === true ? t("manage:members.noAccount") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="m-row m-mbr">
      <MemberAvatar member={member} size={40} />
      <span className="m-tx">
        {name}
        <p>{error ?? hint}</p>
      </span>
      <span className="m-mbt">
        {rolesOf(book, member.id).map((role) => (
          <Pill key={role.id}>
            <RoleDot color={role.color} />{" "}
            {role.team && role.chiefMemberId === member.id
              ? t("manage:members.leads", { role: role.name })
              : role.name}
          </Pill>
        ))}
        {roles.some((entry) => !entry.disabled) ? (
          <ButtonMenu
            label={t("manage:members.rolesOf", { name })}
            entries={roles}
            className="m-ig"
          >
            <Icon name="plus" />
          </ButtonMenu>
        ) : null}
      </span>
      <ButtonMenu
        label={t("manage:members.actions", { name })}
        entries={
          roles.length > 0
            ? [
                ...entries,
                { label: t("manage:sections.roles"), entries: roles },
              ]
            : entries
        }
        className="m-ig"
      >
        <Icon name="dots" />
      </ButtonMenu>
    </li>
  );
}
