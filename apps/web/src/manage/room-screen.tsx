import type { RoomSettings } from "@felis/shared";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { remove, useSidebarMutation } from "../app-views/room-api.ts";
import { IconTile } from "../kit/bits.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { SettingsFrame, SettingsPane } from "./frame.tsx";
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

const tabIcons = {
  general: "gear",
  principal: "ppl",
  access: "lock",
  permissions: "team",
} as const;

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
  const desktop = useDesktop();
  const values = useTabValues(people, room);
  const frame = desktop ? "m-snv" : "m-box";
  return (
    <>
      <h2 className="m-sec"># {room.name || t("roomTitle")}</h2>
      <div className={frame}>
        {roomSections.map((one) => (
          <Link
            key={one}
            to={to}
            params={params}
            search={{ section: one }}
            replace
            aria-current={one === current ? "page" : undefined}
            className={cn(
              "m-row no-underline",
              desktop && one === current && "m-on",
            )}
          >
            <IconTile name={tabIcons[one]} />
            <span className="m-tx">{t(`room.${one}`)}</span>
            {desktop ? null : (
              <>
                <span className="m-val">{values[one]}</span>
                <Icon name="go" />
              </>
            )}
          </Link>
        ))}
      </div>
      <div className={cn(frame, "mt-[18px]")}>
        <button type="button" onClick={onDelete} className="m-row">
          <IconTile name="trash" />
          <span className="m-tx text-danger">{t("room.delete")}</span>
        </button>
      </div>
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
      <p className="m-shp">{t("delete.warning.room")}</p>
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
      workspaceId={workspaceId}
      label={t("manage:roomTitle")}
      title={t("manage:roomTitle")}
      open={section !== undefined}
      list={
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
      workspaceId={workspaceId}
      label={t("manage:roomTitle")}
      title={t("manage:roomTitle")}
      open={false}
      list={
        <p className="m-none" role="status">
          {stored.error ? errorText(stored.error) : t("common:loading")}
        </p>
      }
    >
      {null}
    </SettingsFrame>
  );
}
