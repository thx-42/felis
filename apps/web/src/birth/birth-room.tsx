import {
  agentAppearanceSchema,
  type SidebarMember,
  type ThreadState,
} from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { Conversation } from "../chat/conversation.tsx";
import { ProposalForm } from "../chat/proposal-form.tsx";
import { useDms } from "../dms/queries.ts";
import { Dither } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { Steps } from "../onboarding/onboarding-layout.tsx";
import { DiscardButton } from "./discard-button.tsx";
import { givenAnswers, previewAppearance } from "./preview.ts";
import {
  hasWorkspaceCard,
  useWorkspaceAnswered,
} from "./use-workspace-answered.ts";

const fallback = agentAppearanceSchema.parse({ hue: 45, pattern: "solid" });

function usePreviewToggle(member: SidebarMember | undefined) {
  const { t } = useTranslation("birth");
  const [open, setOpen] = useState(false);
  const toggle = member && (
    <button
      type="button"
      className="m-round m-brtoggle"
      aria-label={t("preview")}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
    >
      <CatAvatar
        seed={member.handle}
        kind="agent"
        appearance={member.appearance ?? fallback}
        size={30}
      />
    </button>
  );
  return { open, toggle };
}

function Preview({
  open,
  member,
  state,
  onApplied,
  onDiscarded,
}: {
  open: boolean;
  member: SidebarMember;
  state: ThreadState | undefined;
  onApplied: () => void;
  onDiscarded: () => void;
}) {
  const { t } = useTranslation("birth");
  const [manual, setManual] = useState(false);
  const messages = state?.messages ?? [];
  const appearance = previewAppearance(member.appearance ?? fallback, messages);
  const proposal = messages.findLast((m) => m.card?.kind === "profile")?.card;
  const name =
    proposal?.kind === "profile"
      ? t("proposedName", { name: proposal.name })
      : member.displayName;
  return (
    <aside
      aria-label={t("preview")}
      className={cn("m-preview md:flex", open ? "flex" : "hidden")}
    >
      <div className="m-pan m-bprev" style={skin({ h: appearance.hue })}>
        <Dither className="m-bprev-dith" />
        <div className="m-bprev-body">
          <span className="m-av" style={skin({ h: appearance.hue, s: 72 })}>
            <CatAvatar
              seed={member.handle}
              kind="agent"
              appearance={appearance}
              size={72}
            />
          </span>
          <strong className="m-bprev-name">{name}</strong>
          <dl>
            {givenAnswers(messages).map((entry) => (
              <div key={entry.question}>
                <dt className="eyebrow">{entry.question}</dt>
                <dd>{entry.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <button
        type="button"
        className="m-lk2 self-center"
        onClick={() => setManual((open) => !open)}
      >
        {t(manual ? "backToChat" : "fillMyself")}
      </button>
      {manual && member.agentId !== undefined ? (
        <ProposalForm
          agentId={member.agentId}
          currentHandle={member.handle}
          initial={{ name: "", handle: "", appearance }}
          onApplied={onApplied}
        />
      ) : null}
      {member.agentId === undefined ? null : (
        <div className="flex flex-col md:mt-auto">
          <DiscardButton agentId={member.agentId} onDiscarded={onDiscarded} />
        </div>
      )}
    </aside>
  );
}

function useBornAgent(workspaceId: string, threadId: string) {
  const sidebar = useSidebar(workspaceId);
  const dms = useDms();
  const dm = dms.data?.dms.find((entry) =>
    entry.threads.some((thread) => thread.id === threadId),
  );
  const members = sidebar.data?.members ?? [];
  const member = members.find(
    (entry) => entry.agentId !== undefined && entry.agentId === dm?.agentId,
  );
  return { members, member };
}

/** Watches the thread for the workspace card's answer (D-283). */
function WorkspaceWatch({
  state,
  onAnswered,
}: {
  state: ThreadState | undefined;
  onAnswered: () => void;
}) {
  useWorkspaceAnswered(state, onAnswered);
  return null;
}

function BirthHead({
  member,
  hue,
  step,
  toggle,
}: {
  member: SidebarMember;
  hue: number;
  step: number;
  toggle: ReactNode;
}) {
  return (
    <header className="m-hd m-bhd">
      {toggle}
      <div className="m-who">
        <span className="m-av" style={skin({ h: hue, s: 54 })}>
          <CatAvatar
            seed={member.handle}
            kind="agent"
            appearance={member.appearance ?? fallback}
            size={54}
          />
        </span>
        <span>{member.displayName}</span>
        <Steps step={step} />
      </div>
    </header>
  );
}

/** The first agent's birth, with the onboarding steps above it. */
function FirstBirth({
  workspaceId,
  threadId,
  members,
  member,
  onBorn,
  onDiscarded,
}: {
  workspaceId: string;
  threadId: string;
  members: SidebarMember[];
  member: SidebarMember;
  onBorn: () => void;
  onDiscarded: () => void;
}) {
  const { t } = useTranslation("birth");
  const { open, toggle } = usePreviewToggle(member);
  const stay = () => undefined;
  const hue = (member.appearance ?? fallback).hue;
  return (
    <Conversation
      workspaceId={workspaceId}
      threadId={threadId}
      title={t("title")}
      members={members}
      onApplied={stay}
      skippable={false}
      headless
      around={(column, state) => (
        <div className="m-birth-solo" style={skin({ h: hue })}>
          <div className="m-haze" aria-hidden="true" />
          <BirthHead
            member={member}
            hue={hue}
            step={hasWorkspaceCard(state) ? 4 : 3}
            toggle={toggle}
          />
          <div className="m-birth-row">
            {column}
            <WorkspaceWatch state={state} onAnswered={onBorn} />
            <Preview
              open={open}
              member={member}
              state={state}
              onApplied={stay}
              onDiscarded={onDiscarded}
            />
          </div>
        </div>
      )}
    />
  );
}

/** Where a new agent works out who it is, by talking with its human. */
export function BirthRoom({
  workspaceId,
  threadId,
  onBorn,
  onDiscarded,
  waitForWorkspace = false,
}: {
  workspaceId: string;
  threadId: string;
  onBorn: () => void;
  onDiscarded: () => void;
  /** The first agent stays until the offered workspace has an answer. */
  waitForWorkspace?: boolean;
}) {
  const { t } = useTranslation("birth");
  const { members, member } = useBornAgent(workspaceId, threadId);
  const { open, toggle } = usePreviewToggle(member);
  if (member === undefined) {
    return <p className="t3 p-[21px] text-center text-sm">{t("arriving")}</p>;
  }
  if (waitForWorkspace) {
    return (
      <FirstBirth
        workspaceId={workspaceId}
        threadId={threadId}
        members={members}
        member={member}
        onBorn={onBorn}
        onDiscarded={onDiscarded}
      />
    );
  }
  return (
    <Conversation
      workspaceId={workspaceId}
      threadId={threadId}
      title={t("title")}
      members={members}
      onApplied={onBorn}
      skippable={false}
      actions={toggle}
      aside={(state) => (
        <Preview
          open={open}
          member={member}
          state={state}
          onApplied={onBorn}
          onDiscarded={onDiscarded}
        />
      )}
    />
  );
}
