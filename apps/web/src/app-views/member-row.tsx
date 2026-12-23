import type { MemberStatus, SidebarMember } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useComputer } from "../computer/queries.ts";
import { useDmSender } from "../dms/use-dm-sender.ts";
import { Crown } from "../kit/crown.tsx";
import { Icon } from "../kit/icon.tsx";
import { useRoleMenu } from "../manage/role-menu.tsx";
import { useStatusLabel, WithStatus } from "../presence/status-dot.tsx";
import { errorText } from "../settings/errors.ts";
import { ButtonMenu, type MenuEntry, RightClickMenu } from "./menu.tsx";

type Props = {
  member: SidebarMember;
  status: MemberStatus | undefined;
  workspaceId: string | undefined;
  onSelect: (member: SidebarMember) => void;
  /** The chief of its group: a crown after its name (D-131). */
  chief?: boolean | undefined;
};

function RowButton({
  member,
  status,
  onSelect,
  chief,
  ...props
}: Omit<Props, "workspaceId">) {
  const { t } = useTranslation("rooms");
  const label = useStatusLabel();
  return (
    <button
      type="button"
      {...props}
      onClick={() => onSelect(member)}
      className="m-row"
    >
      <WithStatus status={status}>
        <MemberAvatar member={member} size={36} />
      </WithStatus>
      <span className="m-tx">
        <b>{member.displayName}</b>
        {status === undefined ? null : <p>{label(status)}</p>}
      </span>
      {chief ? (
        <span className="m-tag m-chft">
          <Crown />
          {t("membersList.chief")}
        </span>
      ) : null}
    </button>
  );
}

/** An agent's row: a right click reaches it without opening its profile. */
function AgentRow(props: Props & { agentId: string }) {
  const { t } = useTranslation("rooms");
  const { member, status, agentId, workspaceId, onSelect, chief } = props;
  // Someone else's agent opens its card, and nothing more.
  const computer = useComputer(member.theirs ? undefined : agentId).data;
  const navigate = useNavigate();
  const { error, sendDm } = useDmSender(workspaceId, () => undefined);
  const roles = useRoleMenu(workspaceId, member);
  const all: MenuEntry[] = [
    { label: t("memberRow.dm"), onSelect: () => void sendDm(agentId) },
    {
      label: t("memberRow.screen"),
      disabled: computer?.enabled !== true,
      onSelect: () => void sendDm(agentId, true),
    },
    { label: t("memberRow.profile"), onSelect: () => onSelect(member) },
    {
      label: t("memberRow.settings"),
      onSelect: () =>
        void navigate({ to: "/agents/$agentId", params: { agentId } }),
    },
  ];
  const card = all.filter((entry) => entry.label === t("memberRow.profile"));
  const here = member.toolsOff
    ? all.filter((entry) => entry.label !== t("memberRow.screen"))
    : all;
  const entries = [...(member.theirs ? card : here), ...roles.entries];
  const failure = error ?? (roles.error ? errorText(roles.error) : undefined);
  return (
    <li>
      <RightClickMenu entries={entries}>
        <div className="m-srw">
          <RowButton
            member={member}
            status={status}
            onSelect={onSelect}
            chief={chief}
          />
          {entries.length > 1 ? (
            <ButtonMenu
              entries={entries}
              label={t("memberRow.actions", { name: member.displayName })}
              className="m-ig"
            >
              <Icon name="dots" />
            </ButtonMenu>
          ) : null}
        </div>
      </RightClickMenu>
      {failure === undefined ? null : (
        <p role="alert" className="px-2 text-xs text-danger">
          {failure}
        </p>
      )}
    </li>
  );
}

/** A person's row: the same right click, for their profile and their roles. */
function HumanRow(props: Props) {
  const { t } = useTranslation("rooms");
  const { member, status, workspaceId, onSelect } = props;
  const roles = useRoleMenu(workspaceId, member);
  const entries: MenuEntry[] = [
    { label: t("memberRow.profile"), onSelect: () => onSelect(member) },
    ...roles.entries,
  ];
  return (
    <li>
      <RightClickMenu entries={entries}>
        <div className="m-srw">
          <RowButton member={member} status={status} onSelect={onSelect} />
          {entries.length > 1 ? (
            <ButtonMenu
              entries={entries}
              label={t("memberRow.actions", { name: member.displayName })}
              className="m-ig"
            >
              <Icon name="dots" />
            </ButtonMenu>
          ) : null}
        </div>
      </RightClickMenu>
      {roles.error ? (
        <p role="alert" className="px-2 text-xs text-danger">
          {errorText(roles.error)}
        </p>
      ) : null}
    </li>
  );
}

export function MemberRow(props: Props) {
  const { agentId } = props.member;
  if (agentId !== undefined) return <AgentRow {...props} agentId={agentId} />;
  return <HumanRow {...props} />;
}
