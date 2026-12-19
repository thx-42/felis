import type { RoomCategory, Sidebar } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { sideHeadingClass } from "../ui/woven.ts";
import { temporaryThread, useEnterThread } from "./branch-api.ts";
import { ButtonMenu, type MenuEntry, RightClickMenu } from "./menu.tsx";
import { moveCategory, moveRoom, useSidebarMutation } from "./room-api.ts";
import { RoomDialog, type RoomDialogRequest } from "./room-dialog.tsx";
import { draggableAs, dropTarget } from "./room-drag.ts";
import { type Actions, categoryEntries } from "./room-entries.ts";
import { dotsClass, RoomRow } from "./room-row.tsx";

const headingClass = `${sideHeadingClass} min-w-0 flex-1 truncate`;

type Props = { workspaceId: string; sidebar: Sidebar; actions: Actions };

function Rooms({
  categoryId,
  ...props
}: Props & { categoryId: string | null }) {
  const rooms = props.sidebar.rooms.filter(
    (room) => room.categoryId === categoryId,
  );
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {rooms.map((room) => (
        <RoomRow key={room.id} room={room} {...props} />
      ))}
    </ul>
  );
}

function Category({ category, ...props }: Props & { category: RoomCategory }) {
  const { t } = useTranslation("rooms");
  const { actions } = props;
  const { id, name } = category;
  const entries = categoryEntries(props.sidebar, category, actions);
  const drop = dropTarget({
    room: (room) =>
      actions.change(() => moveRoom(room, { categoryId: id, beforeId: null })),
    category: (other) => {
      if (other !== id) actions.change(() => moveCategory(other, id));
    },
  });
  return (
    <section className="mt-4" aria-label={name}>
      <RightClickMenu entries={entries}>
        <div
          className="group flex min-h-7 items-center gap-1"
          {...draggableAs("category", id)}
          {...drop}
        >
          <h3 className={headingClass}>{name}</h3>
          <ButtonMenu
            label={t("categoryRow.actions", { name })}
            entries={entries}
            className={dotsClass}
          >
            ⋯
          </ButtonMenu>
        </div>
      </RightClickMenu>
      <Rooms categoryId={id} {...props} />
    </section>
  );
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
  const [request, setRequest] = useState<RoomDialogRequest>();
  const navigate = useNavigate();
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
    settings: (roomId) =>
      void navigate({
        to: "/w/$workspaceId/rooms/$roomId/settings",
        params: { workspaceId, roomId },
      }),
  };
  const top = dropTarget({
    room: (id) =>
      actions.change(() => moveRoom(id, { categoryId: null, beforeId: null })),
  });
  const newAgent = useNewAgent();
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
        <div
          className="flex min-h-[var(--touch)] items-center gap-1 md:min-h-7"
          {...top}
        >
          <h3 className={`${headingClass} block`}>{t("groups.title")}</h3>
          <button
            type="button"
            aria-label={t("newRoom.title")}
            title={t("newRoom.title")}
            onClick={() => setRequest({ kind: "room", categoryId: null })}
            className="grid size-[var(--touch)] flex-none place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:size-6"
          >
            <PlusIcon className="size-4" />
          </button>
        </div>
        {sidebar === undefined ? (
          <p className="mt-3 px-2 text-sm text-ink-3">{t("common:loading")}</p>
        ) : (
          <>
            {sidebar.rooms.length === 0 ? (
              <p className="mt-3 px-2 text-sm text-ink-3">
                {t("groups.empty")}
              </p>
            ) : null}
            <Rooms categoryId={null} {...{ workspaceId, sidebar, actions }} />
            {sidebar.categories.map((category) => (
              <Category
                key={category.id}
                category={category}
                {...{ workspaceId, sidebar, actions }}
              />
            ))}
          </>
        )}
        {(mutation.error ?? temporary.error) === null ? null : (
          <p role="alert" className="mt-2 px-2 text-xs text-danger">
            {(mutation.error ?? temporary.error)?.message}
          </p>
        )}
        <RoomDialog
          workspaceId={workspaceId}
          request={request}
          onClose={() => setRequest(undefined)}
        />
      </div>
    </RightClickMenu>
  );
}
