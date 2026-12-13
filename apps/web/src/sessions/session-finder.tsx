import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import {
  RoomDialog,
  type RoomDialogRequest,
} from "../app-views/room-dialog.tsx";
import { Glyph } from "../shell/glyphs.tsx";
import { useSessions } from "./queries.ts";
import { ByAge } from "./session-list.tsx";
import { SessionRow } from "./session-row.tsx";
import { closeFinder, mountFinder, useSideView } from "./side-view.ts";

type Place = { workspaceId: string; channelId: string; threadId: string };

function Search({
  workspaceId,
  channelId,
  threadId,
  from,
}: Place & { from: string }) {
  const { t } = useTranslation(["chat", "shell"]);
  const [query, setQuery] = useState(from);
  const [request, setRequest] = useState<RoomDialogRequest>();
  const enter = useEnterThread(workspaceId);
  const found = useSessions(workspaceId, { channelId, query, at: threadId });
  const fresh = useMutation({
    mutationFn: async () => enter((await newThread(threadId)).id),
    onSuccess: closeFinder,
  });
  const sessions = found.data?.sessions ?? [];
  const open = (id: string) => {
    closeFinder();
    if (id !== threadId) void enter(id);
  };
  return (
    <>
      {/* The server searches: what was said is not all here. */}
      <Command label={t("sessions.search")} shouldFilter={false} loop>
        <div className="flex h-14 items-center gap-3 border-b border-line px-[18px] text-ink-2">
          <Glyph name="search" />
          <Command.Input
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder={t("sessions.search")}
            className="min-w-0 flex-1 border-0 bg-transparent py-1 text-base text-ink outline-none"
          />
          <kbd className="kbd">{t("shell:search.escape")}</kbd>
        </div>
        <Command.List className="max-h-[min(420px,55dvh)] overflow-y-auto p-2">
          <Command.Item
            value="new-session"
            onSelect={() => fresh.mutate()}
            className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold text-accent data-[selected=true]:bg-hover"
          >
            <span aria-hidden="true" className="text-lg leading-none">
              +
            </span>
            {t("sessions.new")}
          </Command.Item>
          <ByAge
            sessions={sessions}
            row={(session) => (
              <SessionRow
                key={session.threadId}
                session={session}
                current={session.threadId === threadId}
                onOpen={() => open(session.threadId)}
                ask={setRequest}
              />
            )}
          />
          {found.isSuccess && sessions.length === 0 ? (
            <p className="t3 px-3 py-4 text-center text-sm">
              {t("sessions.none")}
            </p>
          ) : null}
          {found.isError || fresh.isError ? (
            <p role="alert" className="px-3 text-sm text-danger">
              {(found.error ?? fresh.error)?.message}
            </p>
          ) : null}
        </Command.List>
      </Command>
      <footer className="border-t border-line px-4 py-2.5 text-xs">
        <Link
          to="/w/$workspaceId/library"
          params={{ workspaceId }}
          search={{ tab: "sessions" }}
          onClick={closeFinder}
          className="text-accent"
        >
          {t("sessions.all")} →
        </Link>
      </footer>
      <RoomDialog
        workspaceId={workspaceId}
        request={request}
        onClose={() => setRequest(undefined)}
      />
    </>
  );
}

/** The sessions of one room or agent, in a window over the conversation. */
export function SessionFinder(place: Place) {
  const { t } = useTranslation("chat");
  const { finder } = useSideView();
  useEffect(mountFinder, []);
  if (finder === undefined) return null;
  return (
    <dialog
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal();
      }}
      aria-label={t("sessions.title")}
      // Not the rename or delete dialog opened from inside it.
      onClose={(event) => event.target === event.currentTarget && closeFinder()}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeFinder();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      className="pop mx-auto mt-[12vh] w-[min(640px,calc(100vw-2rem))] overflow-hidden rounded-lg p-0 text-ink backdrop:bg-bg/70"
    >
      <Search {...place} from={finder.query} />
    </dialog>
  );
}
