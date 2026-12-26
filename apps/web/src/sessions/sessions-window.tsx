import { Command } from "cmdk";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { useEnterThread } from "../app-views/branch-api.ts";
import {
  RoomDialog,
  type RoomDialogRequest,
} from "../app-views/room-dialog.tsx";
import { Icon } from "../kit/icon.tsx";
import { useSessions } from "./queries.ts";
import { ByAge } from "./session-list.tsx";
import { SessionRow } from "./session-row.tsx";

type Listed = {
  workspaceId: string;
  /** Without it, every conversation one may read. */
  channelId?: string | undefined;
  /** The one on screen. */
  threadId?: string | undefined;
  from?: string;
  onNew?: (() => void) | undefined;
  /** Why another one could not be opened. */
  newError?: Error | null;
  onAll?: () => void;
  onClose: () => void;
};

function Search(props: Listed) {
  const { workspaceId, channelId, threadId, onNew, onAll, onClose } = props;
  const { t } = useTranslation(["chat", "common"]);
  const [query, setQuery] = useState(props.from ?? "");
  const [request, setRequest] = useState<RoomDialogRequest>();
  const enter = useEnterThread(workspaceId);
  const agents = useAgents().data?.agents ?? [];
  const found = useSessions(workspaceId, { channelId, query, at: threadId });
  const sessions = found.data?.sessions ?? [];
  const open = (id: string) => {
    onClose();
    if (id !== threadId) void enter(id);
  };
  return (
    <>
      {/* The server searches: what was said is not all here. */}
      <Command label={t("sessions.search")} shouldFilter={false} loop>
        <div className="m-ssq">
          <Icon name="search" />
          <Command.Input
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder={t("sessions.search")}
          />
          <button
            type="button"
            className="m-ig"
            aria-label={t("common:close")}
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>
        <Command.List className="m-sslist">
          {onNew === undefined ? null : (
            <Command.Item
              value="new-session"
              onSelect={onNew}
              className="m-row m-ssrow m-ssnew"
            >
              <Icon name="plus" />
              {t("sessions.new")}
            </Command.Item>
          )}
          <ByAge
            sessions={sessions}
            row={(session) => (
              <SessionRow
                key={session.threadId}
                session={session}
                agent={
                  channelId === undefined
                    ? agents.find(({ id }) => id === session.agentId)
                    : undefined
                }
                current={session.threadId === threadId}
                onOpen={() => open(session.threadId)}
                ask={setRequest}
              />
            )}
          />
          {found.isSuccess && sessions.length === 0 ? (
            <p className="m-hint2 p-6">{t("sessions.none")}</p>
          ) : null}
          {(props.newError ?? found.error) ? (
            <p role="alert" className="m-err">
              {(props.newError ?? found.error)?.message}
            </p>
          ) : null}
        </Command.List>
      </Command>
      {onAll === undefined ? null : (
        <footer className="m-ssall">
          <button type="button" onClick={onAll}>
            {t("sessions.everyone")}
            <Icon name="go" />
          </button>
        </footer>
      )}
      <RoomDialog
        workspaceId={workspaceId}
        request={request}
        onClose={() => setRequest(undefined)}
      />
    </>
  );
}

/** Conversations, in a window that is first a search field. */
export function SessionsWindow({
  title,
  ...listed
}: Listed & { title: string }) {
  const { onClose } = listed;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  // At the end of the page: the styles of where it was opened must not reach it.
  return createPortal(
    <dialog
      ref={dialog}
      aria-label={title}
      // Not the rename or delete dialog opened from inside it.
      onClose={(event) => event.target === event.currentTarget && onClose()}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      className="m-dbox m-ssw"
    >
      <Search {...listed} />
    </dialog>,
    document.body,
  );
}
