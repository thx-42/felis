import type {
  HandoverOutcome,
  Message,
  Run,
  SidebarMember,
  ToolCall,
} from "@felis/shared";
import {
  Fragment,
  type MouseEvent,
  memo,
  type ReactNode,
  useMemo,
} from "react";
import { useTranslation } from "react-i18next";
import { useAutoRead } from "../voice/use-auto-read.ts";
import { proseWithout } from "./asked.ts";
import { MessageFiles } from "./attachments.tsx";
import { Bubble } from "./bubble.tsx";
import { type CardContext, CardView } from "./card-view.tsx";
import { DayMark } from "./day-mark.tsx";
import { Markdown, saidClass } from "./markdown.tsx";
import { MessageActions } from "./message-actions.tsx";
import { Byline, MessageFrame, runTitle } from "./message-frame.tsx";
import { byAuthor } from "./message-groups.tsx";
import { PendingNote } from "./pending-note.tsx";
import { messageAnchor, ReplyQuote } from "./reply.tsx";
import { type Retry, RunMessage } from "./run-message.tsx";
import { RunNotice } from "./run-notice.tsx";
import { useThreadLook } from "./thread-look.ts";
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

function Body({
  message,
  first,
  last,
  tools,
  onTap,
}: {
  message: Message;
  first: boolean;
  last: boolean;
  tools: ReactNode;
  onTap: ((event: MouseEvent) => void) | undefined;
}) {
  const { self } = useThreadLook();
  const text =
    message.card?.kind === "choices"
      ? proseWithout(message.bodyMd, message.card.question)
      : message.bodyMd;
  // A card alone keeps its menu beside it.
  if (!text) return tools ? <div className="m-brow">{tools}</div> : null;
  const mine = message.authorMemberId === self;
  return (
    <Bubble place={{ first, last, mine }} tools={tools} onTap={onTap}>
      <Markdown text={text} className={saidClass} />
    </Bubble>
  );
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
  last,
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
  last: boolean;
}) {
  const { t } = useTranslation("chat");
  const { handover, ...actions } = cards;
  return (
    <MessageActions message={message}>
      {({ editor, tools, onTap }) => (
        <MessageFrame
          member={member}
          run={run}
          at={message.createdAt}
          continued={continued}
          last={last}
          title={runTitle(run)}
          anchor={messageAnchor(message.id)}
          forMemberId={message.forMemberId}
          above={
            message.replyToId === undefined ? undefined : (
              <ReplyQuote replyToId={message.replyToId} />
            )
          }
        >
          {editor ?? (
            <Body
              message={message}
              first={!continued}
              last={last}
              tools={tools}
              onTap={onTap}
            />
          )}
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
    <aside aria-label={t("threadOrigin.label")} className="m-crd m-origin">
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
      time: message.createdAt,
      key: `message-${message.id}`,
      // Signed for its owner is not the same voice as the agent's own.
      author: `${message.authorMemberId}${message.forMemberId ?? ""}`,
      render: (continued: boolean, last: boolean) => (
        <MessageRow
          message={message}
          member={membersById.get(message.authorMemberId)}
          run={message.runId === null ? undefined : runsById.get(message.runId)}
          ending={lastOfRun.get(message.runId) === message.id}
          retryable={message.runId === latest}
          onRetry={onRetry}
          cards={cards}
          continued={continued}
          last={last}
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
      time: run.startedAt,
      key: `run-${run.id}`,
      author: run.agentMemberId,
      render: (continued: boolean, last: boolean) => (
        <RunMessage
          run={run}
          member={membersById.get(run.agentMemberId)}
          retryable={run.id === latest}
          onRetry={onRetry}
          continued={continued}
          last={last}
        />
      ),
    })),
  ].sort((left, right) => left.at.localeCompare(right.at));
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
  const groups = useMemo(() => byAuthor(items), [items]);
  if (items.length === 0) {
    return <p className="m-day">{t("messageList.empty")}</p>;
  }

  return groups.map((group) => (
    <Fragment key={group.key}>
      {group.day === undefined ? null : <DayMark day={group.day} />}
      {group.items.map((item, index) => (
        <Fragment key={item.key}>
          {item.render(index > 0, index === group.items.length - 1)}
        </Fragment>
      ))}
    </Fragment>
  ));
}
