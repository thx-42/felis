import {
  agentAppearanceSchema,
  type SidebarMember,
  type ThreadState,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { Conversation } from "../chat/conversation.tsx";
import { ProposalForm } from "../chat/proposal-form.tsx";
import { useDms } from "../dms/queries.ts";
import { Steps } from "../onboarding/onboarding-layout.tsx";
import { Button } from "../ui/button.tsx";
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
      className="icon-btn size-[var(--touch)] flex-none md:hidden"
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
      className={`${open ? "flex" : "hidden"} md:flex order-first max-h-[45dvh] flex-none flex-col gap-4 overflow-y-auto border-b border-line bg-panel p-3 md:order-last md:max-h-none md:w-[440px] md:border-b-0 md:border-l md:p-7`}
    >
      <div className="card overflow-hidden shadow-[var(--shadow-pop)]">
        <div className="banner hidden h-[130px] md:block">
          <span className="fade fade-radial o-15 -top-48 left-8 [--fade:var(--accent)]" />
          <span className="fade fade-up" />
        </div>
        <div className="relative flex flex-col gap-3.5 p-4 md:-mt-11 md:px-6 md:pb-6 md:pt-0">
          <span className="av av-cat av-xl bg-surface shadow-[0_0_0_4px_var(--surface)]">
            <CatAvatar
              seed={member.handle}
              kind="agent"
              appearance={appearance}
              size={72}
            />
          </span>
          <strong className="h1">{name}</strong>
          <dl className="hidden flex-col gap-3 text-sm md:flex">
            {givenAnswers(messages).map((entry) => (
              <div key={entry.question}>
                <dt className="eyebrow">{entry.question}</dt>
                <dd className="mt-1 leading-snug">{entry.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setManual((open) => !open)}
      >
        {t(manual ? "backToChat" : "fillMyself")}
      </Button>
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
        <>
          <header className="flex h-14 flex-none items-center gap-1 border-b border-line px-2 md:gap-2.5 md:px-5">
            {toggle}
            <h1 className="mr-auto truncate text-sm font-semibold">
              {t("title")}
            </h1>
            <div className="w-40 sm:w-56">
              <Steps step={hasWorkspaceCard(state) ? 4 : 3} />
            </div>
          </header>
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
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
        </>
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
    return <p className="t3 p-6 text-center text-sm">{t("arriving")}</p>;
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
