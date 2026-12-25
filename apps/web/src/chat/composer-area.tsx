import type { SidebarMember, ThreadState, Upload } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { DevtoolsDialog } from "../devtools/devtools-dialog.tsx";
import { showDevtools, useDevtoolsThread } from "../devtools/open-devtools.ts";
import { ActivityLine } from "./activity-line.tsx";
import { Approval } from "./approval.tsx";
import { Composer } from "./composer.tsx";
import {
  type Insight,
  InsightsPanel,
  threadAgents,
} from "./insights-panel.tsx";
import type { SuggestSource } from "./mention-menu.tsx";
import type { LocalCommand, SessionCommand } from "./mention-trigger.ts";
import { asking, openChoices } from "./open-cards.ts";
import type { useReplying } from "./reply.tsx";
import { readDelivery } from "./send-prefs.ts";
import type { useThread } from "./use-thread.ts";

/** Tells the human how a message sent while an agent works will be delivered. */
function SteerHint({ state }: { state: ThreadState }) {
  const { t } = useTranslation("chat");
  const pending = state.toolCalls.some((call) => call.status === "pending");
  const working =
    state.runs.some((entry) => entry.status === "running") &&
    !asking(state) &&
    !pending;
  if (!working) return null;
  const delivery = readDelivery();
  return (
    <p className="px-[5px] text-xs text-ink-3">
      {t(`composer.steerHint.${delivery}`)}{" "}
      <Link
        to="/settings"
        search={{ section: "messages" }}
        className="underline decoration-line-2 underline-offset-2 hover:text-ink-2"
      >
        {t("composer.steerSettings")}
      </Link>
    </p>
  );
}

type ComposerAreaProps = {
  replying: ReturnType<typeof useReplying>;
  onTemporary: (() => Promise<void>) | undefined;
  onSession: ((command: SessionCommand) => Promise<void>) | undefined;
  onNewThread: ((title: string | undefined) => Promise<void>) | undefined;
  state: ThreadState;
  threadId: string;
  workspaceId: string;
  members: readonly SidebarMember[];
  title: string;
  thread: ReturnType<typeof useThread>;
  runAction: (action: () => Promise<void>) => Promise<void>;
  onAttach: ((file: File) => Promise<Upload>) | undefined;
  suggest: SuggestSource;
  tools: ReactNode;
};

function Overlays({
  insight,
  onInsightClose,
  devtoolsOpen,
  onDevtoolsClose,
  state,
  threadId,
  workspaceId,
  members,
}: {
  insight: Insight | undefined;
  onInsightClose: () => void;
  devtoolsOpen: boolean;
  onDevtoolsClose: () => void;
  state: ThreadState;
  threadId: string;
  workspaceId: string;
  members: readonly SidebarMember[];
}) {
  return (
    <>
      {insight === undefined ? null : (
        <InsightsPanel
          insight={insight}
          threadId={threadId}
          agents={threadAgents(state, members)}
          onClose={onInsightClose}
        />
      )}
      {devtoolsOpen ? (
        <DevtoolsDialog
          threadId={threadId}
          workspaceId={workspaceId}
          onClose={onDevtoolsClose}
        />
      ) : null}
    </>
  );
}

/** The input, with its activity strip, with what the agent waits for docked on it. */
export function ComposerArea({
  state,
  members,
  title,
  thread,
  runAction,
  onAttach,
  suggest,
  threadId,
  workspaceId,
  onNewThread,
  onTemporary,
  onSession,
  tools,
  replying,
}: ComposerAreaProps) {
  const { t } = useTranslation("chat");
  const [insight, setInsight] = useState<Insight | undefined>(undefined);
  const cancel = (runId: string) => runAction(() => thread.cancel(runId));
  const devtoolsOpen = useDevtoolsThread() === threadId;
  function onCommand(command: LocalCommand): void {
    if (command === "devtools") {
      setInsight(undefined);
      showDevtools(threadId);
      return;
    }
    setInsight(command);
  }
  const pending = state.toolCalls.find((call) => call.status === "pending");
  const activity = { runs: state.runs, members, onCancel: cancel };
  const run = state.runs.find((entry) => entry.id === pending?.runId);
  const agent = members.find((member) => member.id === run?.agentMemberId);
  return (
    <>
      <Overlays
        insight={insight}
        onInsightClose={() => setInsight(undefined)}
        devtoolsOpen={devtoolsOpen}
        onDevtoolsClose={() => showDevtools(undefined)}
        state={state}
        threadId={threadId}
        workspaceId={workspaceId}
        members={members}
      />
      <Composer
        // One composer per thread: a draft never follows to another one.
        key={threadId}
        draftKey={threadId}
        label={t("conversation.composerLabel", { title })}
        choices={openChoices(state)}
        asker={members.find(
          ({ id }) => id === state.messages.at(-1)?.authorMemberId,
        )}
        onSkip={
          asking(state) ? () => runAction(() => thread.skip()) : undefined
        }
        approval={
          pending === undefined ? undefined : (
            <Approval
              call={pending}
              agentName={agent?.displayName ?? t("conversation.agentFallback")}
              selfMemberId={state.selfMemberId}
              onDecide={(decision) =>
                runAction(() => thread.decide(pending.id, decision))
              }
            />
          )
        }
        onSend={thread.post}
        {...replying}
        onAttach={onAttach}
        suggest={suggest}
        onCommand={onCommand}
        onNewThread={onNewThread}
        onTemporary={onTemporary}
        onSession={onSession}
        tools={tools}
        activity={<ActivityLine {...activity} approvalRunId={pending?.runId} />}
        hint={<SteerHint state={state} />}
      />
    </>
  );
}
