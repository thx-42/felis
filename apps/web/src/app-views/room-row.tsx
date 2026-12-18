import type { Sidebar, SidebarRoom } from "@felis/shared";
import { Link, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { lastSeen } from "../sessions/last-seen.ts";
import { latestSession } from "../sessions/latest.ts";
import { ButtonMenu, RightClickMenu } from "./menu.tsx";
import { moveRoom } from "./room-api.ts";
import { draggableAs, dropTarget } from "./room-drag.ts";
import { type Actions, roomEntries } from "./room-entries.ts";
import { WorkingIcon } from "./working-icon.tsx";

export const linkClass =
  "flex min-h-[var(--touch)] min-w-0 items-center gap-2 rounded-sm px-2.5 text-sm font-medium text-ink-2 no-underline hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:min-h-8";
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
      className={`${linkClass} flex-1 ${here ? "bg-hover !text-ink" : ""} ${unread > 0 && !room.muted ? "font-semibold text-ink" : ""} ${room.muted ? "opacity-60" : ""}`}
      activeProps={{ className: "bg-hover !text-ink" }}
      {...(here && { "aria-current": "page" as const, "data-here": "" })}
    >
      <span
        aria-hidden="true"
        className="w-[17px] text-center text-[15px] text-ink-3 max-md:grid max-md:size-10 max-md:flex-none max-md:place-items-center max-md:rounded-lg max-md:bg-raised max-md:text-ink-2"
      >
        #
      </span>
      <span className="min-w-0 truncate">
        {room.name ?? t("unnamed")}
        {room.preview && (
          <span
            aria-hidden="true"
            className="block truncate text-xs font-normal text-ink-3 md:hidden"
          >
            {room.preview}
          </span>
        )}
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
      <span className="flex-1" />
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
            className={dotsClass}
          >
            ⋯
          </ButtonMenu>
        </div>
      </RightClickMenu>
    </li>
  );
}
