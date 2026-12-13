import type { RoomCategory, Sidebar, SidebarRoom } from "@felis/shared";
import { i18n } from "../i18n/i18n.ts";
import type { MenuEntry } from "./menu.tsx";
import { moveCategory, moveRoom, setMuted, type Target } from "./room-api.ts";
import type { RoomDialogRequest } from "./room-dialog.tsx";

export type Actions = {
  ask: (request: RoomDialogRequest) => void;
  change: (change: () => Promise<void>) => void;
  /** Opens a temporary thread beside this conversation. */
  temporary: (threadId: string) => void;
};

/**
 * Where to put `id` to move it one step: before which sibling (`null`: last).
 * `undefined` when it is already at that end.
 */
export function step(
  ids: readonly string[],
  id: string,
  by: -1 | 1,
): string | null | undefined {
  const at = ids.indexOf(id);
  if (at === -1 || at + by < 0 || at + by >= ids.length) return undefined;
  return by === -1 ? (ids[at - 1] ?? null) : (ids[at + 2] ?? null);
}

function arrows(
  ids: readonly string[],
  id: string,
  move: (beforeId: string | null) => void,
): MenuEntry[] {
  return ([-1, 1] as const).map((by) => {
    const beforeId = step(ids, id, by);
    return {
      label: i18n.t(by === -1 ? "rooms:entries.up" : "rooms:entries.down"),
      disabled: beforeId === undefined,
      onSelect: () => {
        if (beforeId !== undefined) move(beforeId);
      },
    };
  });
}

export function editing(target: Target, { ask }: Actions): MenuEntry[] {
  return [
    {
      label: i18n.t("rooms:entries.rename"),
      onSelect: () => ask({ kind: "rename", target }),
    },
    {
      label: i18n.t("rooms:entries.remove"),
      danger: true,
      onSelect: () => ask({ kind: "delete", target }),
    },
  ];
}

export function roomEntries(
  sidebar: Sidebar,
  room: SidebarRoom,
  actions: Actions,
): MenuEntry[] {
  const { id, categoryId } = room;
  const siblings = sidebar.rooms
    .filter((other) => other.categoryId === categoryId)
    .map((other) => other.id);
  const move = (to: string | null, beforeId: string | null) =>
    actions.change(() => moveRoom(id, { categoryId: to, beforeId }));
  const places = [
    { id: null, name: i18n.t("rooms:newRoom.noCategory") },
    ...sidebar.categories,
  ];
  const managing: MenuEntry[] = [
    {
      label: i18n.t("rooms:entries.edit"),
      onSelect: () => actions.ask({ kind: "edit", roomId: id }),
    },
    {
      label: i18n.t("rooms:entries.access"),
      onSelect: () => actions.ask({ kind: "access", roomId: id }),
    },
    {
      label: i18n.t("rooms:entries.moveTo"),
      entries: places.map((place) => ({
        label: place.name,
        disabled: place.id === categoryId,
        onSelect: () => move(place.id, null),
      })),
    },
    ...arrows(siblings, id, (beforeId) => move(categoryId, beforeId)),
    ...editing(
      { type: "room", id, name: room.name ?? i18n.t("rooms:unnamed") },
      actions,
    ),
  ];
  return [
    {
      label: i18n.t(room.muted ? "rooms:entries.unmute" : "rooms:entries.mute"),
      onSelect: () => actions.change(() => setMuted(id, !room.muted)),
    },
    ...(room.mayWrite
      ? [
          {
            label: i18n.t("rooms:entries.temporaryThread"),
            onSelect: () => actions.temporary(room.mainThreadId),
          },
        ]
      : []),
    ...(room.mayManage ? managing : []),
  ];
}

export function categoryEntries(
  sidebar: Sidebar,
  category: RoomCategory,
  actions: Actions,
): MenuEntry[] {
  const { id, name } = category;
  const ids = sidebar.categories.map((other) => other.id);
  return [
    {
      label: i18n.t("rooms:entries.newRoomHere"),
      onSelect: () => actions.ask({ kind: "room", categoryId: id }),
    },
    ...arrows(ids, id, (beforeId) =>
      actions.change(() => moveCategory(id, beforeId)),
    ),
    ...editing({ type: "category", id, name }, actions),
  ];
}
