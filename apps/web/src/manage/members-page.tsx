import { isOwner, rankOf, rolesOf, type SidebarMember } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu, type MenuEntry } from "../app-views/menu.tsx";
import { ProfileCard } from "../app-views/profile-card.tsx";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useDmSender } from "../dms/use-dm-sender.ts";
import { useStatuses } from "../presence/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Input } from "../ui/input.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { SettingsPane } from "./frame.tsx";
import { icons } from "./icons.ts";
import { LineText, lineClass, RoleDot, Rows } from "./parts.tsx";
import { type People, useChangeRoles } from "./queries.ts";
import { roleEntries } from "./role-menu.tsx";

const kinds = ["all", "human", "agent"] as const;
type Kind = (typeof kinds)[number];

/** The members whose name or a role's name holds the text, the highest first. */
export function membersFound(
  { book, members }: Pick<People, "book" | "members">,
  kind: Kind,
  text: string,
): SidebarMember[] {
  const wanted = text.trim().toLocaleLowerCase();
  const names = (member: SidebarMember) => [
    member.displayName,
    member.handle,
    ...rolesOf(book, member.id).map((role) => role.name),
  ];
  return members
    .filter(
      (member) =>
        (kind === "all" || member.kind === kind) &&
        names(member).some((name) => name.toLocaleLowerCase().includes(wanted)),
    )
    .sort((a, b) => rankOf(book, a.id) - rankOf(book, b.id));
}

type RowProps = {
  workspaceId: string;
  people: People;
  member: SidebarMember;
  change: ReturnType<typeof useChangeRoles>;
  onProfile: () => void;
};

/** What one does with a member, besides their roles. */
function useMemberEntries({
  workspaceId,
  people,
  member,
  onProfile,
}: RowProps) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const { error, sendDm } = useDmSender(workspaceId, () => undefined);
  const { agentId } = member;
  const profile = { label: t("memberRow.profile"), onSelect: onProfile };
  const entries: MenuEntry[] =
    agentId === undefined || member.theirs || member.id === people.self
      ? [profile]
      : [
          profile,
          { label: t("memberRow.dm"), onSelect: () => void sendDm(agentId) },
          {
            label: t("memberRow.settings"),
            onSelect: () =>
              void navigate({ to: "/agents/$agentId", params: { agentId } }),
          },
        ];
  return { entries, error };
}

function MemberLine(props: RowProps) {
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

/** Everyone in the workspace, humans and agents, with their roles. */
export function MembersPage({
  workspaceId,
  people,
  onBack,
}: {
  workspaceId: string;
  people: People;
  onBack: () => void;
}) {
  const { t } = useTranslation("manage");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [shown, setShown] = useState<SidebarMember>();
  const change = useChangeRoles(workspaceId);
  const statuses = useStatuses(workspaceId);
  const found = membersFound(people, kind, text);
  return (
    <SettingsPane title={t("sections.members")} onBack={onBack}>
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="relative min-w-0 flex-1 sm:max-w-[320px]">
          <LineIcon
            d={icons.search}
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3"
          />
          <Input
            type="search"
            aria-label={t("members.search")}
            placeholder={t("members.search")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="pl-9"
          />
        </span>
        <fieldset aria-label={t("members.filter")} className="seg">
          {kinds.map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={kind === one}
              className={kind === one ? "on" : ""}
              onClick={() => setKind(one)}
            >
              {t(`members.kind.${one}`)}
            </button>
          ))}
        </fieldset>
      </div>
      {change.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(change.error)}
        </p>
      ) : null}
      {found.length === 0 ? (
        <p className="text-sm text-ink-3">{t("members.none")}</p>
      ) : (
        <Rows as="ul">
          {found.map((member) => (
            <MemberLine
              key={member.id}
              workspaceId={workspaceId}
              people={people}
              member={member}
              change={change}
              onProfile={() => setShown(member)}
            />
          ))}
        </Rows>
      )}
      {shown ? (
        <ProfileCard
          member={shown}
          status={statuses?.[shown.id]}
          workspaceId={workspaceId}
          onClose={() => setShown(undefined)}
        />
      ) : null}
    </SettingsPane>
  );
}
