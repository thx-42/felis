import type { SidebarMember, ThreadState } from "@felis/shared";
import { type ComponentProps, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useCardIndex } from "../board/board-queries.ts";
import { i18n } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { ApiError } from "../lib/api.ts";
import type { LibraryScope } from "../library/queries.ts";
import { useOrg } from "../org/org-queries.ts";
import { useProjects } from "../projects/queries.ts";
import { SessionOrigin } from "../sessions/session-origin.tsx";
import { Button } from "../ui/button.tsx";
import { ComposerArea } from "./composer-area.tsx";
import { MentionsProvider } from "./mentions.tsx";
import { allRights, type ThreadRights } from "./message-actions.tsx";
import {
  type CardActions,
  MessageList,
  ThreadOrigin,
} from "./message-list.tsx";
import { usePinnedScroll } from "./pinned-scroll.ts";
import { readWithoutReply } from "./read-mark.ts";
import { useReplying } from "./reply.tsx";
import { useCardActions, useStable } from "./stable-actions.ts";
import { ThreadContexts } from "./thread-contexts.tsx";
import { ThreadLook } from "./thread-look.ts";
import { TemporaryNote, useOpeningFor } from "./thread-opening.tsx";
import { useUploadFile } from "./uploads.ts";
import { useSuggestSource } from "./use-suggest-source.ts";
import { useThread } from "./use-thread.ts";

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
  group,
}: {
  group: boolean;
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
  const onRetry = useStable((runId: string) =>
    runAction(() => thread.retry(runId)),
  );
  const messageCards = useCardActions(state, cards, (outcome) =>
    runAction(() => thread.handover(outcome)),
  );
  const docked =
    write && state?.toolCalls.find((call) => call.status === "pending");
  if (
    responder &&
    state?.origin === null &&
    !state.messages.length &&
    !state.runs.length
  ) {
    return (
      <div className="m-hello">
        <MemberAvatar member={responder} size={72} />
        {t("conversation.responder", { name: responder.displayName })}
      </div>
    );
  }
  if (state !== undefined) {
    return (
      <ThreadLook.Provider value={{ self: state.selfMemberId, group }}>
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
          onRetry={onRetry}
          cards={messageCards}
        />
        {readWithoutReply(state) ? (
          <p className="m-read">{t("conversation.read")}</p>
        ) : null}
      </ThreadLook.Provider>
    );
  }
  if (error === null) {
    return <p className="m-day">{t("conversation.loading")}</p>;
  }
  return (
    <div className="flex flex-col items-center gap-[13px] px-[13px] py-[34px] text-center">
      <p className="text-sm text-danger">{error.message}</p>
      <Button variant="secondary" onClick={() => void thread.refetch()}>
        {t("conversation.retry")}
      </Button>
    </div>
  );
}

/** In place of the field, for someone who may only read the room (D-230). */
function ReadOnlyNote() {
  const { t } = useTranslation("chat");
  return <p className="m-ssf m-ronly">{t("conversation.readOnly")}</p>;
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

/** A plain title, for a conversation that belongs to no agent or room. */
function PlainHead({ title, actions }: { title: string; actions: ReactNode }) {
  return (
    <header className="m-hd m-plain">
      <h1 className="m-who">{title}</h1>
      {actions}
    </header>
  );
}

/** Where a conversation started, when it came from a messaging app. */
function StartedOn({ state }: { state: ThreadState | undefined }) {
  const { t } = useTranslation("chat");
  if (!state?.sessionOrigin) return null;
  return (
    <div className="m-ssf">
      <SessionOrigin origin={state.sessionOrigin} />
      {t("sessions.startedOn")}
    </div>
  );
}

function ConversationBody({
  workspaceId,
  threadId,
  title,
  to = title,
  head,
  tint = 270,
  group = false,
  members,
  present = members,
  responder,
  temporary = false,
  rights = allRights,
  aside,
  lead,
  around,
  actions,
  onApplied = () => undefined,
  skippable = true,
  headless = false,
  composerTools,
  onNewSession,
  noteScope,
}: {
  workspaceId: string;
  threadId: string;
  title: string;
  /** Whom the field writes to, when the title names the session. */
  to?: string;
  /** At the top, instead of the title: who it is with, and its sessions. */
  head?: ReactNode;
  /** The hue washed behind the top. */
  tint?: number;
  /** Several speak here: their names and faces show. */
  group?: boolean;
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
  /** A personal agent's private conversation reads its own library. */
  noteScope?: LibraryScope | undefined;
}) {
  const { t } = useTranslation("chat");
  const thread = useThread(workspaceId, threadId);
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
  const replying = useReplying(members, threadId);
  const shared = { write: rights.write, state, members, thread, runAction };
  const column = (
    <section className="m-scr" style={skin({ h: tint })}>
      {headless ? null : (
        <>
          <div className="m-haze" aria-hidden="true" />
          {head ?? <PlainHead title={title} actions={actions} />}
        </>
      )}
      {temporary ? (
        <TemporaryNote onLeave={() => window.history.back()} />
      ) : null}
      <StartedOn state={state} />
      <section
        ref={scrollRef}
        onScroll={onScroll}
        aria-label={t("conversation.messagesLabel", { title })}
        className="m-log"
      >
        <div ref={contentRef} className={group ? "m-thread m-g" : "m-thread"}>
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
              group={group}
              responder={rights.write ? responder : undefined}
              error={thread.error}
              cards={{ onApplied, workspaceId }}
            />
          </ThreadContexts>
        </div>
      </section>
      {actionError === undefined ? null : (
        <p role="alert" className="m-err">
          {actionError}
        </p>
      )}
      <WritingArea
        {...shared}
        title={to}
        workspaceId={workspaceId}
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
