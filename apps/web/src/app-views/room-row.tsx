import type { Sidebar, SidebarRoom } from "@felis/shared";
import { Link, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PreviewTime } from "../dms/preview-time.tsx";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { lastSeen } from "../sessions/last-seen.ts";
import { latestSession } from "../sessions/latest.ts";
import { ButtonMenu, RightClickMenu } from "./menu.tsx";
import { moveRoom } from "./room-api.ts";
import { draggableAs, dropTarget } from "./room-drag.ts";
import { type Actions, roomEntries } from "./room-entries.ts";
import { WorkingIcon } from "./working-icon.tsx";

export const linkClass =
  "flex min-h-[var(--touch)] min-w-0 items-center gap-2 rounded-sm px-1 py-2 text-sm font-medium text-ink-2 no-underline hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:min-h-8 md:gap-2 md:px-2.5 md:py-0";
export const dotsClass =
  "grid size-[var(--touch)] flex-none place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:size-7 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100 md:data-[state=open]:opacity-100";

function RoomName({
  workspaceId,
  room,
  members,
}: {
  workspaceId: string;
  room: SidebarRoom;
  members: Sidebar["members"];
}) {
  const { t } = useTranslation("rooms");
  const { threadId: open } = useParams({ strict: false });
  const author = members.find((m) => m.id === room.previewAuthor)?.displayName;
  const here =
    open === room.mainThreadId || room.threads.some(({ id }) => id === open);
  const unread = room.threads.reduce(
    (n, entry) => n + entry.unread,
    room.unread,
  );
  return (
    <Link
      to="/w/$workspaceId/t/$threadId"
      params={{
        workspaceId,
        threadId: latestSession(
          [{ id: room.mainThreadId, unread: room.unread }, ...room.threads],
          room.mainThreadId,
          lastSeen(room.id),
        ),
      }}
      draggable={false}
      aria-label={room.name ?? t("unnamed")}
      className={`${linkClass} flex-1 max-md:min-h-[60px] max-md:gap-3 ${here ? "bg-hover !text-ink" : ""} ${unread > 0 && !room.muted ? "font-semibold text-ink" : ""} ${room.muted ? "opacity-60" : ""}`}
      activeProps={{ className: "bg-hover !text-ink" }}
      {...(here && { "aria-current": "page" as const, "data-here": "" })}
    >
      <span
        aria-hidden="true"
        className="grid size-10 flex-none place-items-center rounded-xl bg-raised text-[15px] text-ink-2 md:block md:size-auto md:w-[17px] md:rounded-none md:bg-transparent md:text-center md:text-ink-3"
      >
        #
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:block">
        <span className="block truncate max-md:text-[15px] max-md:font-semibold">
          {room.name ?? t("unnamed")}
        </span>
        {room.preview && (
          <span
            aria-hidden="true"
            className={`block truncate text-[13px] leading-tight font-normal md:hidden ${unread > 0 && !room.muted ? "text-ink-2" : "text-ink-3"}`}
          >
            {author && <b className="font-medium">{author} · </b>}
            {room.preview}
          </span>
        )}
      </span>
      <span className="md:hidden">
        <PreviewTime at={room.previewAt} />
      </span>
      {room.muted ? (
        <span
          role="img"
          title={t("muted")}
          aria-label={t("muted")}
          className="text-xs"
        >
          🔕
        </span>
      ) : null}
      <WorkingIcon ids={room.working} members={members} />
      {room.muted ? null : <UnreadBadge count={unread} />}
    </Link>
  );
}

/** A room, with its menu; its sessions are listed beside the conversation. */
export function RoomRow({
  workspaceId,
  sidebar,
  room,
  actions,
}: {
  workspaceId: string;
  sidebar: Sidebar;
  room: SidebarRoom;
  actions: Actions;
}) {
  const { t } = useTranslation("rooms");
  const entries = roomEntries(sidebar, room, actions);
  const dropBefore = dropTarget({
    room: (id) => {
      const { categoryId } = room;
      if (id === room.id) return;
      actions.change(() => moveRoom(id, { categoryId, beforeId: room.id }));
    },
  });
  return (
    <li {...dropBefore}>
      <RightClickMenu entries={entries}>
        <div
          className="group flex items-center gap-1"
          {...draggableAs("room", room.id)}
        >
          <RoomName
            workspaceId={workspaceId}
            room={room}
            members={sidebar.members}
          />
          <ButtonMenu
            label={t("roomRow.actions", {
              name: room.name ?? t("unnamed"),
            })}
            entries={entries}
            className={`${dotsClass} max-md:not-focus-visible:sr-only`}
          >
            ⋯
          </ButtonMenu>
        </div>
      </RightClickMenu>
    </li>
  );
}
