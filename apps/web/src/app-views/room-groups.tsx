import type { Sidebar } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { RoomSettingsSheet } from "../manage/room-sheet.tsx";
import { temporaryThread, useEnterThread } from "./branch-api.ts";
import { type MenuEntry, RightClickMenu } from "./menu.tsx";
import { moveRoom, useSidebarMutation } from "./room-api.ts";
import { Category, GroupHead, Rooms, useFolded } from "./room-category.tsx";
import { RoomDialog, type RoomDialogRequest } from "./room-dialog.tsx";
import { dropTarget } from "./room-drag.ts";
import type { Actions } from "./room-entries.ts";

/** What the menus of the rooms do, and the dialog one of them asked for. */
function useRoomActions(workspaceId: string) {
  const [request, setRequest] = useState<RoomDialogRequest>();
  const [settingsOf, setSettingsOf] = useState<string>();
  const mutation = useSidebarMutation<void>(workspaceId);
  const enter = useEnterThread(workspaceId);
  const temporary = useMutation({
    mutationFn: async (threadId: string) =>
      enter((await temporaryThread(threadId)).id),
  });
  const actions: Actions = {
    ask: setRequest,
    change: mutation.mutate,
    temporary: temporary.mutate,
    settings: setSettingsOf,
  };
  const error = mutation.error ?? temporary.error;
  return { actions, error, request, setRequest, settingsOf, setSettingsOf };
}

/** Rooms out of any category first, then one group per category. */
export function RoomGroups({
  workspaceId,
  sidebar,
}: {
  workspaceId: string;
  sidebar: Sidebar | undefined;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const room = useRoomActions(workspaceId);
  const { actions, error, request, setRequest } = room;
  const top = dropTarget({
    room: (id) =>
      actions.change(() => moveRoom(id, { categoryId: null, beforeId: null })),
  });
  const newAgent = useNewAgent();
  const [folded, fold] = useFolded(`rooms.${workspaceId}`);
  // Rooms outside any category get a heading only when there are some, or nothing else.
  const loose =
    sidebar?.categories.length === 0 ||
    sidebar?.rooms.some((room) => room.categoryId === null);
  // A right click on the empty part of the list creates something.
  const blank: MenuEntry[] = [
    {
      label: t("newRoom.title"),
      onSelect: () => setRequest({ kind: "room", categoryId: null }),
    },
    {
      label: t("newCategory.title"),
      onSelect: () => setRequest({ kind: "category" }),
    },
    {
      label: t("createMenu.agent"),
      onSelect: () => newAgent(workspaceId),
    },
  ];
  return (
    <RightClickMenu entries={blank}>
      <div data-tour="rooms" className="flex-1">
        {sidebar === undefined ? (
          <p className="m-emp">{t("common:loading")}</p>
        ) : (
          <>
            {loose ? (
              <div className="m-cat" {...top}>
                <GroupHead
                  name={t("groups.title")}
                  folded={folded}
                  addLabel={t("newRoom.title")}
                  onFold={fold}
                  onAdd={() => setRequest({ kind: "room", categoryId: null })}
                />
              </div>
            ) : null}
            {folded && loose ? null : (
              <Rooms categoryId={null} {...{ workspaceId, sidebar, actions }} />
            )}
            {sidebar.rooms.length === 0 ? (
              <p className="m-emp">{t("groups.empty")}</p>
            ) : null}
            {sidebar.categories.map((category) => (
              <Category
                key={category.id}
                category={category}
                {...{ workspaceId, sidebar, actions }}
              />
            ))}
          </>
        )}
        {error === null ? null : (
          <p role="alert" className="mt-2 px-2 text-xs text-danger">
            {error.message}
          </p>
        )}
        <RoomDialog
          workspaceId={workspaceId}
          request={request}
          onClose={() => setRequest(undefined)}
        />
        {room.settingsOf === undefined ? null : (
          <RoomSettingsSheet
            workspaceId={workspaceId}
            roomId={room.settingsOf}
            onClose={() => room.setSettingsOf(undefined)}
          />
        )}
      </div>
    </RightClickMenu>
  );
}
