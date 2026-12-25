import type { AgentSummary, MemberStatus, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useComputer } from "../computer/queries.ts";
import { ScreenPanel } from "../computer/screen-panel.tsx";
import { useDmSender } from "../dms/use-dm-sender.ts";
import { cn } from "../lib/cn.ts";
import { formatMemberSince } from "../lib/member-since.ts";
import { ModelLine } from "../models/model-line.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useStatusLabel, WithStatus } from "../presence/status-dot.tsx";
import { Badge } from "../ui/badge.tsx";
import { Button } from "../ui/button.tsx";
import { ProfileGroup } from "./profile-group.tsx";
import {
  OwnerLine,
  PersonalNote,
  useOwnerMember,
} from "./profile-personal.tsx";
import { ProfileTop } from "./profile-top.tsx";

function InfoSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 text-left">
      <h3 className="eyebrow">{title}</h3>
      <div className="mt-[5px] text-sm">{children}</div>
    </div>
  );
}

const dotClass: Record<MemberStatus, string> = {
  online: "",
  idle: "warn",
  dnd: "err",
  offline: "off",
  working: "busy",
  computing: "busy",
  waiting: "warn",
  reviewing: "busy",
};

type ContentProps = {
  member: SidebarMember;
  status: MemberStatus | undefined;
  agent: AgentSummary | undefined;
  workspaceName: string | undefined;
  /** Where the card is opened: its group and place there. */
  workspaceId: string | undefined;
  canSendDm: boolean;
  pending: boolean;
  error: string | undefined;
  onSendDm: () => void;
  /** Opens the agent's screen, when it has a computer. */
  onScreen: (() => void) | undefined;
  /** A personal agent's owner, when they are in this workspace too. */
  owner: SidebarMember | undefined;
  /** Opens the owner's profile. */
  onOwner: () => void;
  onClose: () => void;
};

/**
 * Whose agent it is, then the name with its tag, role and handle beside the
 * avatar.
 */
function Identity({
  member,
  status,
  workspaceName,
  owner,
  onOwner,
  onClose,
}: ContentProps) {
  const { t } = useTranslation("rooms");
  const label = useStatusLabel();
  const isAgent = member.kind === "agent";
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-[5px] md:items-start md:pt-[13px]">
      <OwnerLine member={member} owner={owner} onOwner={onOwner} />
      <h2 className="h2 flex items-center gap-2 text-xl">
        {member.displayName}
        <Badge variant={isAgent ? "agent" : "human"} size="tag">
          {isAgent ? t("badge.agent") : t("badge.human")}
        </Badge>
        {member.retired ? <Badge size="tag">{t("badge.retired")}</Badge> : null}
        {member.personal ? (
          <Badge size="tag">{t("badge.personal")}</Badge>
        ) : null}
      </h2>
      {member.title ? (
        <p className="text-sm font-medium text-accent">{member.title}</p>
      ) : null}
      <p className="t2 text-sm">
        <span className="mono">@{member.handle}</span>
        {isAgent && workspaceName !== undefined ? ` · ${workspaceName}` : null}
      </p>
      {status === undefined ? null : (
        <p className="t2 flex items-center gap-2 text-sm">
          <span aria-hidden="true" className={cn("dot", dotClass[status])} />
          {[label(status), member.statusNote].filter(Boolean).join(" · ")}
        </p>
      )}
      <PersonalNote member={member} onClose={onClose} />
    </div>
  );
}

function Actions({
  member,
  canSendDm,
  pending,
  onSendDm,
  onScreen,
  onClose,
}: ContentProps) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:pt-[13px]">
      {canSendDm ? (
        <Button variant="accent" disabled={pending} onClick={onSendDm}>
          {pending ? t("profileCard.opening") : t("profileCard.sendMessage")}
        </Button>
      ) : null}
      {onScreen === undefined ? null : (
        <Button variant="secondary" onClick={onScreen}>
          {t("profileCard.screen")}
        </Button>
      )}
      {member.kind === "agent" &&
      member.agentId !== undefined &&
      !member.theirs &&
      !member.retired ? (
        <Link
          to="/agents/$agentId"
          params={{ agentId: member.agentId }}
          className="btn max-md:min-h-[var(--touch)]"
          onClick={onClose}
        >
          {t("profileCard.edit")}
        </Link>
      ) : null}
    </div>
  );
}

function ProfileContent(props: ContentProps) {
  const { t, i18n } = useTranslation("rooms");
  const { member, agent, error } = props;
  const isAgent = member.kind === "agent";
  return (
    <div className="flex flex-col gap-[13px] px-[21px] pb-[21px]">
      <div className="flex flex-col items-center gap-[13px] text-center md:flex-row md:items-start md:gap-[13px] md:text-left">
        <span
          className={cn(
            "-mt-[34px] grid size-20 flex-none place-items-center",
            member.avatarUrl && "rounded-full border border-line bg-panel",
          )}
        >
          <WithStatus status={props.status}>
            <MemberAvatar member={member} size={64} />
          </WithStatus>
        </span>
        <Identity {...props} />
        <Actions {...props} />
      </div>
      <ProfileGroup member={member} workspaceId={props.workspaceId} />
      <div className="grid gap-[13px] border-t border-line pt-[13px] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <InfoSection title={t("profileCard.about")}>
          {member.description === undefined || member.description === ""
            ? t("profileCard.noDescription")
            : member.description}
        </InfoSection>
        {isAgent ? (
          <>
            <InfoSection title={t("profileCard.model")}>
              {agent === undefined ? "—" : <ModelLine agent={agent} />}
            </InfoSection>
            <InfoSection
              title={t("profileCard.file")}
            >{`${member.handle}.md`}</InfoSection>
          </>
        ) : null}
        {member.memberSince === undefined ? null : (
          <InfoSection title={t("profileCard.memberSince")}>
            {formatMemberSince(member.memberSince, i18n.language)}
          </InfoSection>
        )}
      </div>
      {error === undefined ? null : (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The agent as its owner sees it, and the name of the workspace it lives in. */
function useAgentPlace(agentId: string | undefined) {
  const me = useMe();
  const agents = useAgents();
  const agent = agents.data?.agents.find((item) => item.id === agentId);
  const workspaceName = me.data?.workspaces.find(
    (workspace) => workspace.id === agent?.workspaceId,
  )?.name;
  return { agent, workspaceName };
}

function useModalOpen(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, [ref]);
}

export function ProfileCard({
  member,
  status,
  workspaceId,
  onClose,
}: {
  member: SidebarMember;
  status?: MemberStatus | undefined;
  workspaceId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const agentId = member.agentId;
  const computer = useComputer(
    member.theirs || member.retired ? undefined : agentId,
  ).data;
  const [screen, setScreen] = useState(false);
  const { error, pending, sendDm } = useDmSender(workspaceId, onClose);
  const { agent, workspaceName } = useAgentPlace(agentId);
  const [viewing, setViewing] = useState<SidebarMember>();
  const ownerMember = useOwnerMember(member, workspaceId);
  useModalOpen(dialogRef);

  return (
    <>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click outside the card lands on the dialog itself (its backdrop); Escape already closes it from the keyboard. */}
      <dialog
        ref={dialogRef}
        onClose={onClose}
        onClick={(event) => event.target === event.currentTarget && onClose()}
        aria-label={t("profileCard.label", { name: member.displayName })}
        className="m-dbox m-auto w-[min(46rem,calc(100vw-2rem))] overflow-hidden p-0 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:m-0 max-md:w-full max-md:rounded-b-none"
      >
        {screen && agentId !== undefined ? (
          <ScreenPanel agentId={agentId} onClose={() => setScreen(false)} />
        ) : null}
        <ProfileTop member={member} onClose={onClose} />
        <ProfileContent
          member={member}
          status={status}
          agent={agent}
          workspaceName={workspaceName}
          workspaceId={workspaceId}
          canSendDm={
            member.kind === "agent" &&
            agentId !== undefined &&
            workspaceId !== undefined &&
            !member.theirs &&
            !member.retired
          }
          pending={pending}
          error={error}
          onSendDm={() => {
            if (agentId !== undefined) void sendDm(agentId);
          }}
          onScreen={
            computer?.enabled === true && !member.toolsOff
              ? () => setScreen(true)
              : undefined
          }
          owner={ownerMember}
          onOwner={() => setViewing(ownerMember)}
          onClose={onClose}
        />
      </dialog>
      {viewing === undefined ? null : (
        <ProfileCard
          member={viewing}
          {...(workspaceId === undefined ? {} : { workspaceId })}
          onClose={() => setViewing(undefined)}
        />
      )}
    </>
  );
}
