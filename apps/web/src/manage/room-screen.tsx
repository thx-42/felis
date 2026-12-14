import type { RoomSettings } from "@felis/shared";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { remove, useSidebarMutation } from "../app-views/room-api.ts";
import { errorText } from "../settings/errors.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { SettingsFrame, SettingsPane, TabFace, tabClass } from "./frame.tsx";
import { type People, usePeople } from "./queries.ts";
import { RoomAccess } from "./room-access.tsx";
import {
  problemOf,
  type RoomSection,
  roomSections,
  useRoomDraft,
  useRoomSettings,
} from "./room-draft.ts";
import { RoomGeneral } from "./room-general.tsx";
import { RoomPermissions } from "./room-permissions.tsx";
import { RoomPrincipal } from "./room-principal.tsx";

type Where = { workspaceId: string; roomId: string };

const pages = {
  general: RoomGeneral,
  principal: RoomPrincipal,
  access: RoomAccess,
  permissions: RoomPermissions,
};

/** What each tab is set to, read beside its name. */
function useTabValues(people: People, room: RoomSettings) {
  const { t } = useTranslation("manage");
  const { principal, entry } = room;
  const team = people.book.roles.find((role) => role.id === principal?.id);
  return {
    general: undefined,
    principal: team ? team.name : people.nameOf(principal?.id ?? null),
    access: t(`access.${entry === null ? "open" : "closed"}.name`),
    permissions: undefined,
  };
}

const to = "/w/$workspaceId/rooms/$roomId/settings";

function RoomTabs({
  current,
  people,
  room,
  onDelete,
  ...params
}: Where & {
  current: RoomSection;
  people: People;
  room: RoomSettings;
  onDelete: () => void;
}) {
  const { t } = useTranslation("manage");
  const values = useTabValues(people, room);
  return (
    <>
      {roomSections.map((one) => (
        <Link
          key={one}
          to={to}
          params={params}
          search={{ section: one }}
          replace
          aria-current={one === current ? "page" : undefined}
          className={tabClass}
        >
          <TabFace icon={one} label={t(`room.${one}`)} value={values[one]} />
        </Link>
      ))}
      <button
        type="button"
        onClick={onDelete}
        className={`${tabClass} mt-auto !text-danger`}
      >
        <TabFace icon="remove" label={t("room.delete")} />
      </button>
    </>
  );
}

function DeleteRoom({
  workspaceId,
  roomId,
  name,
  onClose,
}: Where & { name: string; onClose: () => void }) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const mutation = useSidebarMutation<void>(workspaceId, () =>
    navigate({
      to: "/w/$workspaceId",
      params: { workspaceId },
      // Nothing left to save: the draft goes with its room.
      ignoreBlocker: true,
    }),
  );
  return (
    <FormDialog
      title={t("delete.title.room", { name })}
      submitLabel={t("delete.submit")}
      danger
      state={mutation}
      onClose={onClose}
      onSubmit={() =>
        mutation.mutate(() => remove({ type: "room", id: roomId, name }))
      }
    >
      <p className="text-sm text-ink-2">{t("delete.warning.room")}</p>
    </FormDialog>
  );
}

function Loaded({
  workspaceId,
  roomId,
  people,
  stored,
}: Where & { people: People; stored: RoomSettings }) {
  const { t } = useTranslation(["manage", "rooms"]);
  const { section } = useSearch({
    from: "/app/w/$workspaceId/rooms/$roomId/settings",
  });
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const draft = useRoomDraft(workspaceId, roomId, stored);
  const { room, saved } = draft;
  const current: RoomSection = section ?? "general";
  const Page = pages[current];
  const params = { workspaceId, roomId };
  const problem = draft.dirty ? problemOf(people, room) : undefined;
  return (
    <SettingsFrame
      label={t("manage:roomTitle")}
      open={section !== undefined}
      head={
        <div className="mb-3 flex flex-col gap-0.5 px-2.5">
          <span className="eyebrow">{t("manage:roomTitle")}</span>
          <strong className="text-[17px] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]">
            # {room.name || t("rooms:unnamed")}
          </strong>
        </div>
      }
      tabs={
        <RoomTabs
          {...params}
          current={current}
          people={people}
          room={room}
          onDelete={() => setDeleting(true)}
        />
      }
    >
      <SettingsPane
        title={t(`manage:room.${current}`)}
        onBack={() => void navigate({ to, params, search: {}, replace: true })}
      >
        <Page
          workspaceId={workspaceId}
          people={people}
          room={room}
          set={draft.set}
        />
        <UnsavedBar
          dirty={draft.dirty}
          saving={draft.saving}
          blocked={problem !== undefined}
          error={problem ? t(`manage:room.${problem}`) : draft.error}
          onReset={draft.reset}
          onSave={draft.save}
          stays={(next) =>
            next.pathname === `/w/${workspaceId}/rooms/${roomId}/settings`
          }
        />
      </SettingsPane>
      {deleting ? (
        <DeleteRoom
          {...params}
          name={saved.name}
          onClose={() => setDeleting(false)}
        />
      ) : null}
    </SettingsFrame>
  );
}

/** A room's settings, on one page with vertical tabs (D-244). */
export function RoomSettingsScreen({ workspaceId, roomId }: Where) {
  const { t } = useTranslation(["manage", "common"]);
  const stored = useRoomSettings(roomId);
  const people = usePeople(workspaceId);
  if (stored.data && people) {
    return (
      <Loaded
        key={roomId}
        workspaceId={workspaceId}
        roomId={roomId}
        people={people}
        stored={stored.data}
      />
    );
  }
  return (
    <SettingsFrame
      label={t("manage:roomTitle")}
      open={false}
      head={null}
      tabs={
        <p className="px-2.5 text-sm text-ink-3" role="status">
          {stored.error ? errorText(stored.error) : t("common:loading")}
        </p>
      }
    >
      {null}
    </SettingsFrame>
  );
}
