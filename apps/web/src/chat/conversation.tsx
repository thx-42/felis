import type {
  HandoverOutcome,
  SidebarMember,
  ThreadState,
} from "@felis/shared";
import { type ComponentProps, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useCardIndex } from "../board/board-queries.ts";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import type { LibraryScope } from "../library/queries.ts";
import { useOrg } from "../org/org-queries.ts";
import { useProjects } from "../projects/queries.ts";
import { SessionOrigin } from "../sessions/session-row.tsx";
import { Button } from "../ui/button.tsx";
import { ComposerArea } from "./composer-area.tsx";
import { MentionsProvider } from "./mentions.tsx";
import { allRights, type ThreadRights } from "./message-actions.tsx";
import {
  type CardActions,
  MessageList,
  ThreadOrigin,
} from "./message-list.tsx";
import { openHandover } from "./open-cards.ts";
import { usePinnedScroll } from "./pinned-scroll.ts";
import { useReplying } from "./reply.tsx";
import { ThreadContexts } from "./thread-contexts.tsx";
import { TemporaryNote, useOpeningFor } from "./thread-opening.tsx";
import { useUploadFile } from "./uploads.ts";
import { useGuardedThread } from "./use-guarded-thread.ts";
import { useSuggestSource } from "./use-suggest-source.ts";
import type { useThread } from "./use-thread.ts";

function failureText(failure: unknown): string {
  if (failure instanceof ApiError) return failure.message;
  return i18n.t("chat:conversation.actionFailed");
}

function useActionError() {
  const [actionError, setActionError] = useState<string | undefined>(undefined);
  async function runAction(action: () => Promise<void>): Promise<void> {
    setActionError(undefined);
    try {
      await action();
    } catch (failure) {
      setActionError(failureText(failure));
    }
  }

  return { actionError, runAction };
}

function ThreadBody({
  write,
  responder,
  state,
  error,
  members,
  thread,
  runAction,
  cards,
}: {
  write: boolean;
  responder: SidebarMember | undefined;
  state: ThreadState | undefined;
  error: Error | null;
  members: readonly SidebarMember[];
  thread: ReturnType<typeof useThread>;
  runAction: (action: () => Promise<void>) => Promise<void>;
  cards: CardActions;
}) {
  const { t } = useTranslation("chat");
  const docked =
    write && state?.toolCalls.find((call) => call.status === "pending");
  if (
    responder &&
    state?.origin === null &&
    !state.messages.length &&
    !state.runs.length
  ) {
    return (
      <div className="mx-auto flex max-w-[808px] items-center gap-2 px-4 py-5 text-sm text-ink-2 md:px-6">
        <MemberAvatar member={responder} size={28} />
        {t("conversation.responder", { name: responder.displayName })}
      </div>
    );
  }
  if (state !== undefined) {
    return (
      <>
        {state.origin === null ? null : (
          <ThreadOrigin message={state.origin} members={members} />
        )}
        <MessageList
          messages={state.messages}
          runs={state.runs}
          toolCalls={
            docked
              ? state.toolCalls.filter((call) => call !== docked)
              : state.toolCalls
          }
          members={members}
          onRetry={(runId) => runAction(() => thread.retry(runId))}
          cards={cardActions(state, cards, (outcome) =>
            runAction(() => thread.handover(outcome)),
          )}
        />
      </>
    );
  }
  if (error === null) {
    return (
      <p className="px-4 py-8 text-center text-sm text-ink-3">
        {t("conversation.loading")}
      </p>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <p className="text-sm text-danger">{error.message}</p>
      <Button variant="secondary" onClick={() => void thread.refetch()}>
        {t("conversation.retry")}
      </Button>
    </div>
  );
}

/** What a card may do; the hand-over still open answers from its message. */
function cardActions(
  state: ThreadState,
  base: CardActions,
  answer: (outcome: HandoverOutcome) => Promise<void>,
): CardActions {
  const handover = openHandover(state);
  if (handover === undefined) return base;
  return { ...base, handover: { messageId: handover.messageId, answer } };
}

/** In place of the field, for someone who may only read the room (D-230). */
function ReadOnlyNote() {
  const { t } = useTranslation("chat");
  return (
    <p className="flex-none border-t border-line px-5 py-4 text-center text-sm text-ink-3">
      {t("conversation.readOnly")}
    </p>
  );
}

function WritingArea({
  write,
  state,
  ...props
}: Omit<ComponentProps<typeof ComposerArea>, "state"> & {
  write: boolean;
  state: ThreadState | undefined;
}) {
  if (!write) return <ReadOnlyNote />;
  return state === undefined ? null : <ComposerArea state={state} {...props} />;
}

export function Conversation(props: ComponentProps<typeof ConversationBody>) {
  const { workspaceId, members } = props;
  const groups = useOrg(workspaceId).data?.groups;
  const cards = useCardIndex(workspaceId).data?.cards;
  const projects = useProjects(workspaceId).data?.projects;
  return (
    <MentionsProvider value={{ members, workspaceId, groups, cards, projects }}>
      <ConversationBody {...props} />
    </MentionsProvider>
  );
}

function ThreadTitle({
  title,
  subtitle,
  origin,
}: {
  title: string;
  subtitle: string;
  origin: ThreadState["sessionOrigin"];
}) {
  return (
    <div className="mr-auto flex min-w-0 flex-col">
      <h1 className="truncate text-[15px] leading-tight font-semibold">
        {title}
      </h1>
      {origin || subtitle ? (
        <div className="flex min-w-0 items-center gap-2 text-xs text-ink-3">
          {origin ? <SessionOrigin origin={origin} /> : null}
          <span className="truncate">{subtitle}</span>
        </div>
      ) : null}
    </div>
  );
}

function ConversationBody({
  workspaceId,
  threadId,
  title,
  to = title,
  subtitle = "",
  members,
  present = members,
  responder,
  temporary = false,
  rights = allRights,
  aside,
  lead,
  around,
  back,
  actions,
  onApplied = () => undefined,
  skippable = true,
  headless = false,
  composerTools,
  onNewSession,
  beforeSend,
  noteScope,
}: {
  workspaceId: string;
  threadId: string;
  title: string;
  /** Whom the field writes to, when the title names the session. */
  to?: string;
  /** Under the title: a room's description, where a thread comes from. */
  subtitle?: string;
  members: SidebarMember[];
  /** Who is in this channel, offered by @; everyone by default. */
  present?: SidebarMember[];
  responder?: SidebarMember | undefined;
  /** What the reader may do here; everything outside rooms (D-230). */
  rights?: ThreadRights | undefined;
  /** No file and no message menu: nothing of it may stay. */
  temporary?: boolean;
  /** Above the messages, such as what a session came to. */
  lead?: ReactNode;
  /** A panel beside the messages, fed by the same thread. */
  aside?: (state: ThreadState | undefined) => ReactNode;
  /** What holds the messages instead of the page: a window over the app. */
  around?: (column: ReactNode, state: ThreadState | undefined) => ReactNode;
  /** At the start of the header, on a phone: the way back to the list. */
  back?: ReactNode;
  /** Buttons at the end of the header. */
  actions?: ReactNode;
  onApplied?: () => void;
  /** Files and message menus; none during an agent's birth. */
  skippable?: boolean;
  /** No title bar: the column it sits in already names it. */
  headless?: boolean;
  /** In the input, beside the attach button: who answers, for a code session. */
  composerTools?: ReactNode;
  /** `/new` opens this instead of a thread, as in a code session (D-184). */
  onNewSession?: () => Promise<void>;
  /** What must hold before a message leaves, such as its project turned on. */
  beforeSend?: (() => Promise<void>) | undefined;
  /** A personal agent's private conversation reads its own library. */
  noteScope?: LibraryScope | undefined;
}) {
  const { t } = useTranslation("chat");
  const thread = useGuardedThread(workspaceId, threadId, beforeSend);
  // Files are not offered during an agent's birth.
  const upload = useUploadFile(workspaceId, threadId);
  const { files, source } = useSuggestSource(workspaceId, present, noteScope);

  const state = thread.state;
  const opening = useOpeningFor(workspaceId, threadId, {
    skippable,
    onNewSession,
  });
  const { scrollRef, contentRef, onScroll } = usePinnedScroll();
  const { actionError, runAction } = useActionError();
  const replying = useReplying(members);
  const shared = { write: rights.write, state, members, thread, runAction };
  const column = (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-bg">
      <header
        hidden={headless}
        className="flex h-14 flex-none items-center gap-1 border-b border-line px-1 md:px-5"
      >
        {back}
        <ThreadTitle
          title={title}
          subtitle={subtitle}
          origin={state?.sessionOrigin}
        />
        {actions}
      </header>
      {temporary ? <TemporaryNote /> : null}
      <section
        ref={scrollRef}
        onScroll={onScroll}
        aria-label={t("conversation.messagesLabel", { title })}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        <div ref={contentRef} className="mt-auto">
          {lead}
          <ThreadContexts
            files={files}
            state={state}
            workspaceId={workspaceId}
            threadId={threadId}
            members={members}
            menus={{ actions: skippable && !temporary, reply: skippable }}
            rights={rights}
            onReply={replying.onReply}
          >
            <ThreadBody
              {...shared}
              responder={rights.write ? responder : undefined}
              error={thread.error}
              cards={{ onApplied, workspaceId }}
            />
          </ThreadContexts>
        </div>
      </section>
      {actionError === undefined ? null : (
        <p role="alert" className="px-4 py-1 text-xs text-danger">
          {actionError}
        </p>
      )}
      <WritingArea
        {...shared}
        title={to}
        onAttach={skippable && !temporary ? upload : undefined}
        suggest={source}
        tools={composerTools}
        threadId={threadId}
        replying={replying}
        {...opening}
      />
    </section>
  );
  if (around !== undefined) return around(column, state);
  if (aside === undefined) return column;
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      {column}
      {aside(state)}
    </div>
  );
}
