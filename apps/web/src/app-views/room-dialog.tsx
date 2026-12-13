import { NewCategoryDialog, NewRoomDialog } from "./create-dialogs.tsx";
import { DeleteDialog, EditRoomDialog, RenameDialog } from "./edit-dialogs.tsx";
import { useSidebar } from "./queries.ts";
import { RoomAccessDialog } from "./room-access-dialog.tsx";
import type { Target } from "./room-api.ts";

export type RoomDialogRequest =
  | { kind: "edit"; roomId: string }
  | { kind: "access"; roomId: string }
  | { kind: "room"; categoryId: string | null }
  | { kind: "category" }
  | { kind: "rename"; target: Target }
  | { kind: "delete"; target: Target };

/** The dialog asked for by a menu, if any. */
export function RoomDialog({
  workspaceId,
  request,
  onClose,
}: {
  workspaceId: string;
  request: RoomDialogRequest | undefined;
  onClose: () => void;
}) {
  const sidebar = useSidebar(workspaceId).data;
  if (request === undefined || sidebar === undefined) return null;
  const common = { workspaceId, sidebar, onClose };
  switch (request.kind) {
    case "edit": {
      const room = sidebar.rooms.find((entry) => entry.id === request.roomId);
      return room ? (
        <EditRoomDialog {...common} room={room} members={sidebar.members} />
      ) : null;
    }
    case "access": {
      const room = sidebar.rooms.find((entry) => entry.id === request.roomId);
      return room ? (
        <RoomAccessDialog {...common} room={room} members={sidebar.members} />
      ) : null;
    }
    case "room":
      return <NewRoomDialog {...common} categoryId={request.categoryId} />;
    case "category":
      return <NewCategoryDialog {...common} />;
    case "rename":
      return <RenameDialog {...common} target={request.target} />;
    case "delete":
      return <DeleteDialog {...common} target={request.target} />;
  }
}
