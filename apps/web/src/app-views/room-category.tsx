import type { RoomCategory, Sidebar } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { ButtonMenu, RightClickMenu } from "./menu.tsx";
import { moveCategory, moveRoom } from "./room-api.ts";
import { draggableAs, dropTarget } from "./room-drag.ts";
import { type Actions, categoryEntries } from "./room-entries.ts";
import { RoomRow } from "./room-row.tsx";

export type RoomsProps = {
  workspaceId: string;
  sidebar: Sidebar;
  actions: Actions;
};

const foldedKey = (id: string) => `felis.folded.${id}`;

/** Whether a group is folded, as it was left on this device. */
export function useFolded(id: string): [boolean, () => void] {
  const [folded, setFolded] = useState(
    () => localStorage.getItem(foldedKey(id)) !== null,
  );
  return [
    folded,
    () => {
      if (folded) localStorage.removeItem(foldedKey(id));
      else localStorage.setItem(foldedKey(id), "1");
      setFolded(!folded);
    },
  ];
}

/** A group's heading: a click folds it, the « + » adds to it. */
export function GroupHead({
  name,
  folded,
  addLabel,
  onFold,
  onAdd,
  children,
}: {
  name: string;
  folded: boolean;
  onFold: () => void;
  /** Absent where the list ends with its own way to add. */
  addLabel?: string;
  onAdd?: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      <button type="button" aria-expanded={!folded} onClick={onFold}>
        <Icon name={folded ? "go" : "down"} />
        <span className="min-w-0 truncate">{name}</span>
      </button>
      {children}
      {onAdd === undefined ? null : (
        <button
          type="button"
          className="m-add"
          aria-label={addLabel}
          title={addLabel}
          onClick={onAdd}
        >
          <Icon name="plus" />
        </button>
      )}
    </>
  );
}

export function Rooms({
  categoryId,
  ...props
}: RoomsProps & { categoryId: string | null }) {
  return (
    <ul className="m-rooms">
      {props.sidebar.rooms
        .filter((room) => room.categoryId === categoryId)
        .map((room) => (
          <RoomRow key={room.id} room={room} {...props} />
        ))}
    </ul>
  );
}

/** A category: folded or not, dragged to its place, and its rooms under it. */
export function Category({
  category,
  ...props
}: RoomsProps & { category: RoomCategory }) {
  const { t } = useTranslation("rooms");
  const { actions } = props;
  const { id, name } = category;
  const [folded, fold] = useFolded(id);
  const entries = categoryEntries(props.sidebar, category, actions);
  const drop = dropTarget({
    room: (room) =>
      actions.change(() => moveRoom(room, { categoryId: id, beforeId: null })),
    category: (other) => {
      if (other !== id) actions.change(() => moveCategory(other, id));
    },
  });
  return (
    <section aria-label={name}>
      <RightClickMenu entries={entries}>
        <div
          className="m-cat m-hasmenu"
          {...draggableAs("category", id)}
          {...drop}
        >
          <GroupHead
            name={name}
            folded={folded}
            addLabel={t("entries.newRoomHere")}
            onFold={fold}
            onAdd={() => actions.ask({ kind: "room", categoryId: id })}
          >
            <ButtonMenu
              label={t("categoryRow.actions", { name })}
              entries={entries}
              className="m-more3"
            >
              ⋯
            </ButtonMenu>
          </GroupHead>
        </div>
      </RightClickMenu>
      {folded ? null : <Rooms categoryId={id} {...props} />}
    </section>
  );
}
