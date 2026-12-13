import {
  type CreateRoom,
  type CreateRoomCategory,
  createdRoomSchema,
  createRoomCategorySchema,
  createRoomSchema,
  type EditRoom,
  editRoomSchema,
  type MoveRoom,
  moveRoomCategorySchema,
  moveRoomSchema,
  type RoomAccess,
  renameSchema,
  roomAccessSchema,
  roomCategorySchema,
  threadTitleSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

/** What can be renamed, moved or deleted in the room list. */
export type Target = {
  type: "room" | "category" | "thread";
  id: string;
  name: string;
};

const encoded = encodeURIComponent;

function path(target: Pick<Target, "type" | "id">): string {
  const bases = {
    room: "rooms",
    category: "room-categories",
    thread: "threads",
  };
  const base = bases[target.type];
  return `/api/${base}/${encoded(target.id)}`;
}

export const rename = (target: Target, name: string) =>
  apiVoid(path(target), {
    method: "PATCH",
    body:
      target.type === "thread"
        ? threadTitleSchema.parse({ title: name })
        : renameSchema.parse({ name }),
  });

export const editRoom = (id: string, edit: EditRoom) =>
  apiVoid(path({ type: "room", id }), {
    method: "PATCH",
    body: editRoomSchema.parse(edit),
  });

export const roomAccess = (id: string) =>
  api(`${path({ type: "room", id })}/access`, roomAccessSchema);

export const setRoomAccess = (id: string, access: RoomAccess) =>
  apiVoid(`${path({ type: "room", id })}/access`, {
    method: "PUT",
    body: roomAccessSchema.parse(access),
  });

export const remove = (target: Target) => apiVoid(path(target));

export const moveRoom = (id: string, move: MoveRoom) =>
  apiVoid(`${path({ type: "room", id })}/move`, {
    method: "POST",
    body: moveRoomSchema.parse(move),
  });

export const moveCategory = (id: string, beforeId: string | null) =>
  apiVoid(`${path({ type: "category", id })}/move`, {
    method: "POST",
    body: moveRoomCategorySchema.parse({ beforeId }),
  });

export const createRoom = (workspaceId: string, input: CreateRoom) =>
  api(`/api/workspaces/${encoded(workspaceId)}/rooms`, createdRoomSchema, {
    body: createRoomSchema.parse(input),
  });

export const createCategory = (
  workspaceId: string,
  input: CreateRoomCategory,
) =>
  api(
    `/api/workspaces/${encoded(workspaceId)}/room-categories`,
    roomCategorySchema,
    { body: createRoomCategorySchema.parse(input) },
  );

/** Runs a change to the rooms, then reloads the list before going on. */
export function useSidebarMutation<T>(
  workspaceId: string,
  onDone?: (result: T) => unknown,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: () => Promise<T>) => change(),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sidebar", workspaceId] }),
        // The sessions' window and the private chats list the same threads.
        queryClient.invalidateQueries({ queryKey: ["sessions", workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ["dms"] }),
      ]);
      await onDone?.(result);
    },
  });
}

/** Silences a conversation (room or private) or gives it its sound back. */
export const setMuted = (channelId: string, muted: boolean) =>
  apiVoid(`/api/channels/${encoded(channelId)}/mute`, {
    method: "POST",
    body: { muted },
  });
