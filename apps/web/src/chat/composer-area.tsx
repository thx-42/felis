import type { SidebarMember, ThreadState, Upload } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityLine } from "./activity-line.tsx";
import { Approval } from "./approval.tsx";
import { Composer } from "./composer.tsx";
import { HandoverPanel } from "./handover-panel.tsx";
import {
  type Insight,
  InsightsPanel,
  threadAgents,
} from "./insights-panel.tsx";
import type { SuggestSource } from "./mention-menu.tsx";
import type { SessionCommand } from "./mention-trigger.ts";
import { asking, openChoices, openHandover } from "./open-cards.ts";
import type { useReplying } from "./reply.tsx";
import type { useThread } from "./use-thread.ts";

/** The activity line and the input, with what the agent waits for docked on it. */
export function ComposerArea({
  state,
  members,
  title,
  thread,
  runAction,
  onAttach,
  suggest,
  threadId,
  onNewThread,
  onTemporary,
  onSession,
  tools,
  replying,
}: {
  replying: ReturnType<typeof useReplying>;
  onTemporary: (() => Promise<void>) | undefined;
  onSession: ((command: SessionCommand) => Promise<void>) | undefined;
  onNewThread: ((title: string | undefined) => Promise<void>) | undefined;
  state: ThreadState;
  threadId: string;
  members: readonly SidebarMember[];
  title: string;
  thread: ReturnType<typeof useThread>;
  runAction: (action: () => Promise<void>) => Promise<void>;
  onAttach: ((file: File) => Promise<Upload>) | undefined;
  suggest: SuggestSource;
  tools: ReactNode;
}) {
  const { t } = useTranslation("chat");
  const [insight, setInsight] = useState<Insight | undefined>(undefined);
  const pending = state.toolCalls.find((call) => call.status === "pending");
  const run = state.runs.find((entry) => entry.id === pending?.runId);
  const agent = members.find((member) => member.id === run?.agentMemberId);
  const handover = openHandover(state);
  const author = members.find(({ id }) => id === handover?.authorMemberId);
  return (
    <>
      <ActivityLine
        runs={state.runs}
        members={members}
        onCancel={(runId) => runAction(() => thread.cancel(runId))}
      />
      {insight === undefined ? null : (
        <InsightsPanel
          insight={insight}
          threadId={threadId}
          agents={threadAgents(state, members)}
          onClose={() => setInsight(undefined)}
        />
      )}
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
          pending === undefined ? (
            handover === undefined ? undefined : (
              <HandoverPanel
                card={handover.card}
                agentId={author?.agentId}
                agentName={
                  author?.displayName ?? t("conversation.agentFallback")
                }
                onAnswer={thread.handover}
              />
            )
          ) : (
            <Approval
              call={pending}
              agentName={agent?.displayName ?? t("conversation.agentFallback")}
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
        onCommand={setInsight}
        onNewThread={onNewThread}
        onTemporary={onTemporary}
        onSession={onSession}
        tools={tools}
      />
    </>
  );
}
