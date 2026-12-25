import type { Sidebar, SidebarRoom } from "@felis/shared";
import { Link, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PreviewTime } from "../dms/preview-time.tsx";
import { UnreadDot } from "../dms/unread-dot.tsx";
import { Dither, Pix } from "../kit/bits.tsx";
import { useDesktop } from "../kit/device.ts";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { lastSeen } from "../sessions/last-seen.ts";
import { latestSession } from "../sessions/latest.ts";
import { ButtonMenu, RightClickMenu } from "./menu.tsx";
import { moveRoom } from "./room-api.ts";
import { draggableAs, dropTarget } from "./room-drag.ts";
import { type Actions, roomEntries } from "./room-entries.ts";

/** A room's square, in a colour of its own. */
export function RoomTile({ room }: { room: Pick<SidebarRoom, "id"> }) {
  return (
    <span
      className="m-hash"
      aria-hidden="true"
      style={skin({ h: hueFor(room.id) })}
    >
      <Dither />
      <b>#</b>
    </span>
  );
}

/** On a phone: the room, its last words and when they were said. */
function Preview({
  room,
  members,
}: {
  room: SidebarRoom;
  members: Sidebar["members"];
}) {
  const { t } = useTranslation("rooms");
  const author = members.find((m) => m.id === room.previewAuthor)?.displayName;
  return (
    <>
      <RoomTile room={room} />
      <span className="m-tx">
        <b>
          {room.name ?? t("unnamed")}
          <PreviewTime at={room.previewAt} />
        </b>
        <p>
          {room.preview
            ? `${author === undefined ? "" : `${author} : `}${room.preview}`
            : room.description}
        </p>
      </span>
    </>
  );
}

function RoomLink({
  workspaceId,
  room,
  members,
}: {
  workspaceId: string;
  room: SidebarRoom;
  members: Sidebar["members"];
}) {
  const { t } = useTranslation("rooms");
  const desktop = useDesktop();
  const { threadId: open } = useParams({ strict: false });
  const here =
    open === room.mainThreadId || room.threads.some(({ id }) => id === open);
  const unread = room.muted
    ? 0
    : room.threads.reduce((n, entry) => n + entry.unread, room.unread);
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
      className={cn(
        "m-row",
        desktop && "m-rm",
        unread > 0 && "m-un",
        here && "m-on",
        room.muted && "opacity-60",
      )}
      {...(here && { "aria-current": "page" as const, "data-here": "" })}
    >
      {desktop ? (
        <>
          <span className="m-h" aria-hidden="true">
            #
          </span>
          <span className="min-w-0 flex-1 truncate">
            {room.name ?? t("unnamed")}
          </span>
        </>
      ) : (
        <Preview room={room} members={members} />
      )}
      {room.muted ? <span className="sr-only">{t("muted")}</span> : null}
      {room.working.length > 0 ? <Pix /> : null}
      <UnreadDot count={unread} />
    </Link>
  );
}

/** A room, with its menu; its sessions are listed in the conversation. */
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
        <div className="m-hasmenu" {...draggableAs("room", room.id)}>
          <RoomLink
            workspaceId={workspaceId}
            room={room}
            members={sidebar.members}
          />
          <ButtonMenu
            label={t("roomRow.actions", { name: room.name ?? t("unnamed") })}
            entries={entries}
            className="m-more3"
          >
            ⋯
          </ButtonMenu>
        </div>
      </RightClickMenu>
    </li>
  );
}
