import { isOwner, rolesOf, type SidebarMember } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useDmSender } from "../dms/use-dm-sender.ts";
import { networkName } from "../settings/gateway/helpers.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { icons } from "./icons.ts";
import { LineText, lineClass, RoleDot } from "./parts.tsx";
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
  return (
    <li className={`${lineClass} flex-wrap`}>
      <MemberAvatar member={member} size={32} />
      <span className="w-36 flex-none max-md:w-auto max-md:flex-1">
        <LineText name={name} hint={error ?? kind} />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 max-md:order-last max-md:flex-none max-md:basis-full max-md:pl-11">
        {member.networks?.map((network) => (
          <span key={network} className="chip">
            {networkName(network)}
          </span>
        ))}
        {member.noAccount === true ? (
          <span className="chip text-ink-3">
            {t("manage:members.noAccount")}
          </span>
        ) : null}
        {rolesOf(book, member.id).map((role) => (
          <span key={role.id} className="chip">
            <RoleDot color={role.color} />
            {role.team && role.chiefMemberId === member.id
              ? t("manage:members.leads", { role: role.name })
              : role.name}
          </span>
        ))}
        {roles.some((entry) => !entry.disabled) ? (
          <ButtonMenu
            label={t("manage:members.rolesOf", { name })}
            entries={roles}
            className="chip cursor-pointer !px-1.5 hover:bg-hover hover:text-ink max-md:h-8 max-md:!px-2.5"
          >
            <LineIcon d={icons.plus} className="size-[13px]" />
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
        className="icon-btn max-md:size-[var(--touch)]"
      >
        <LineIcon d={icons.more} className="[stroke-width:2.6]" />
      </ButtonMenu>
    </li>
  );
}
