import type {
  HandoverOutcome,
  Message,
  Run,
  SidebarMember,
  ToolCall,
} from "@felis/shared";
import { Fragment, memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAutoRead } from "../voice/use-auto-read.ts";
import { proseWithout } from "./asked.ts";
import { MessageFiles } from "./attachments.tsx";
import { type CardContext, CardView } from "./card-view.tsx";
import { Markdown } from "./markdown.tsx";
import { MessageActions } from "./message-actions.tsx";
import { Byline, MessageFrame, runTitle } from "./message-frame.tsx";
import { PendingNote } from "./pending-note.tsx";
import { messageAnchor, ReplyQuote } from "./reply.tsx";
import { type Retry, RunMessage } from "./run-message.tsx";
import { RunNotice } from "./run-notice.tsx";
import { type ThreadItem, toolItems } from "./tool-items.tsx";

export type CardActions = Pick<CardContext, "onApplied" | "workspaceId"> & {
  /** The hand-over still waiting, answered from its message. */
  handover?: {
    messageId: string;
    answer: (outcome: HandoverOutcome) => Promise<void>;
  };
};

const noCards: CardActions = {
  onApplied: () => undefined,
  workspaceId: undefined,
};

function Body({ message }: { message: Message }) {
  const text =
    message.card?.kind === "choices"
      ? proseWithout(message.bodyMd, message.card.question)
      : message.bodyMd;
  return text ? <Markdown text={text} /> : null;
}

const MessageRow = memo(function MessageRow({
  message,
  member,
  run,
  ending,
  retryable,
  onRetry,
  cards,
  continued,
}: {
  message: Message;
  member: SidebarMember | undefined;
  run: Run | undefined;
  /** The last message of its turn: the one that says how the turn ended. */
  ending: boolean;
  retryable: boolean;
  onRetry: Retry;
  cards: CardActions;
  continued: boolean;
}) {
  const { t } = useTranslation("chat");
  const { handover, ...actions } = cards;
  return (
    <MessageActions message={message}>
      {(editor) => (
        <MessageFrame
          member={member}
          run={run}
          at={message.createdAt}
          continued={continued}
          title={runTitle(run)}
          anchor={messageAnchor(message.id)}
          above={
            message.replyToId === undefined ? undefined : (
              <ReplyQuote replyToId={message.replyToId} />
            )
          }
        >
          {editor ?? <Body message={message} />}
          {message.pending === undefined ? null : (
            <PendingNote
              messageId={message.id}
              authorMemberId={message.authorMemberId}
              pending={message.pending}
            />
          )}
          <MessageFiles ids={message.mentions.files} />
          {message.card ? (
            <CardView
              card={message.card}
              context={{
                ...actions,
                agentId: member?.agentId,
                authorMemberId: message.authorMemberId,
                authorName:
                  member?.displayName ?? t("conversation.agentFallback"),
                onHandover:
                  handover?.messageId === message.id
                    ? handover.answer
                    : undefined,
                currentHandle: member?.handle ?? "",
                messageId: message.id,
              }}
            />
          ) : null}
          {run === undefined || !ending ? null : (
            <RunNotice
              run={run}
              retryable={retryable}
              onRetry={onRetry}
              agentId={member?.agentId}
            />
          )}
        </MessageFrame>
      )}
    </MessageActions>
  );
});

/** The message a thread was opened under, quoted above it. */
export function ThreadOrigin({
  message,
  members,
}: {
  message: Message;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("chat");
  return (
    <aside
      aria-label={t("threadOrigin.label")}
      className="mx-auto mt-4 w-full max-w-[760px] rounded-md border border-line bg-panel px-3.5 py-2.5"
    >
      <Byline
        member={members.find((entry) => entry.id === message.authorMemberId)}
        at={message.createdAt}
      />
      <Markdown text={message.bodyMd} />
    </aside>
  );
}

function threadItems(
  messages: readonly Message[],
  runs: readonly Run[],
  toolCalls: readonly ToolCall[],
  membersById: Map<string, SidebarMember>,
  onRetry: Retry,
  cards: CardActions,
): ThreadItem[] {
  const runsById = new Map(runs.map((run) => [run.id, run]));
  const covered = new Set(messages.map((message) => message.runId));
  // Only the latest turn of the thread can be run again.
  const latest = runs.at(-1)?.id;
  // A turn that wrote several messages says once, under the last, why it stopped.
  const lastOfRun = new Map(
    messages.map((message) => [message.runId, message.id]),
  );
  // A resumed run already has messages: its new text still shows live.
  const pending = runs.filter((run) =>
    run.status === "running"
      ? run.text.length > 0
      : !covered.has(run.id) && !["done", "waiting"].includes(run.status),
  );
  return [
    ...messages.map((message) => ({
      // Not read yet: it waits under what the agent is writing.
      at: message.pending === undefined ? message.createdAt : "99999",
      key: `message-${message.id}`,
      runId: message.runId,
      author: message.authorMemberId,
      render: (continued: boolean) => (
        <MessageRow
          message={message}
          member={membersById.get(message.authorMemberId)}
          run={message.runId === null ? undefined : runsById.get(message.runId)}
          ending={lastOfRun.get(message.runId) === message.id}
          retryable={message.runId === latest}
          onRetry={onRetry}
          cards={cards}
          continued={continued}
        />
      ),
    })),
    ...toolItems(toolCalls, runsById, membersById),
    ...pending.map((run) => ({
      // Text being written is always the newest thing in the thread.
      at:
        run.status === "running" || run.startedAt.length === 0
          ? "9999"
          : run.startedAt,
      key: `run-${run.id}`,
      runId: run.id,
      author: run.agentMemberId,
      render: (continued: boolean) => (
        <RunMessage
          run={run}
          member={membersById.get(run.agentMemberId)}
          retryable={run.id === latest}
          onRetry={onRetry}
          continued={continued}
        />
      ),
    })),
  ].sort((left, right) => left.at.localeCompare(right.at));
}

/** One item, told what of its turn sits just above it. */
function stacked(item: ThreadItem, above: ThreadItem | undefined) {
  // A human's answer is filed under the turn it resumes: it keeps its name.
  const continued =
    item.runId !== null &&
    above?.runId === item.runId &&
    above.author === item.author;
  return (
    <Fragment key={item.key}>
      {item.render(continued, continued && above?.line === true)}
    </Fragment>
  );
}

export function MessageList({
  messages,
  runs,
  toolCalls = [],
  members,
  onRetry,
  cards = noCards,
}: {
  messages: readonly Message[];
  runs: readonly Run[];
  toolCalls?: readonly ToolCall[];
  members: readonly SidebarMember[];
  onRetry: (runId: string) => Promise<void>;
  cards?: CardActions;
}) {
  const { t } = useTranslation("chat");
  const membersById = useMemo(
    () => new Map(members.map((member) => [member.id, member])),
    [members],
  );
  useAutoRead(messages);
  const shown = useMemo(
    () => messages.filter((message) => !message.hidden),
    [messages],
  );
  const items = useMemo(
    () => threadItems(shown, runs, toolCalls, membersById, onRetry, cards),
    [shown, runs, toolCalls, membersById, onRetry, cards],
  );
  if (items.length === 0) {
    return (
      <p className="px-4 py-8 text-center text-sm text-ink-3">
        {t("messageList.empty")}
      </p>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[808px] flex-col gap-2 px-3 py-3 md:px-6 md:py-4">
      {items.map((item, index) => stacked(item, items[index - 1]))}
    </div>
  );
}
