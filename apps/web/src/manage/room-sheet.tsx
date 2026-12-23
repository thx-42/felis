import type { RoomSettings } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { remove, useSidebarMutation } from "../app-views/room-api.ts";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { type People, usePeople } from "./queries.ts";
import { RoomAccess } from "./room-access.tsx";
import { problemOf, useRoomDraft, useRoomSettings } from "./room-draft.ts";
import { RoomGeneral } from "./room-general.tsx";
import { RoomPermissions } from "./room-permissions.tsx";
import { RoomPrincipal } from "./room-principal.tsx";

type Where = { workspaceId: string; roomId: string };

const parts = {
  general: RoomGeneral,
  access: RoomAccess,
  principal: RoomPrincipal,
  permissions: RoomPermissions,
} as const;
const order = ["general", "access", "principal", "permissions"] as const;

function DeleteRoom({
  workspaceId,
  roomId,
  name,
  onClose,
  onGone,
}: Where & { name: string; onClose: () => void; onGone: () => void }) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const mutation = useSidebarMutation<void>(workspaceId, () => {
    onGone();
    return navigate({
      to: "/w/$workspaceId",
      params: { workspaceId },
      // Nothing left to save: the draft goes with its room.
      ignoreBlocker: true,
    });
  });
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
  people,
  stored,
  onClose,
  ...params
}: Where & { people: People; stored: RoomSettings; onClose: () => void }) {
  const { t } = useTranslation("manage");
  const [deleting, setDeleting] = useState(false);
  const [refused, setRefused] = useState(0);
  const { workspaceId, roomId } = params;
  const draft = useRoomDraft(workspaceId, roomId, stored);
  const { room, saved, dirty } = draft;
  const problem = dirty ? problemOf(people, room) : undefined;
  return (
    <Sheet
      title={`# ${saved.name}`}
      wide
      onClose={onClose}
      mayClose={() => {
        if (dirty) setRefused((count) => count + 1);
        return !dirty;
      }}
    >
      {order.map((one) => {
        const Part = parts[one];
        return (
          <section key={one} aria-label={t(`room.${one}`)}>
            <h3 className="m-sub">{t(`room.${one}`)}</h3>
            <Part
              workspaceId={workspaceId}
              people={people}
              room={room}
              set={draft.set}
            />
          </section>
        );
      })}
      <div className="m-box mt-4">
        <button
          type="button"
          className="m-row"
          onClick={() => setDeleting(true)}
        >
          <Icon name="trash" className="text-danger" />
          <span className="m-tx text-danger">{t("room.delete")}</span>
        </button>
      </div>
      <UnsavedBar
        dirty={dirty}
        nudge={refused}
        saving={draft.saving}
        blocked={problem !== undefined}
        error={problem ? t(`room.${problem}`) : draft.error}
        onReset={draft.reset}
        onSave={draft.save}
      />
      {deleting ? (
        <DeleteRoom
          {...params}
          name={saved.name}
          onClose={() => setDeleting(false)}
          onGone={onClose}
        />
      ) : null}
    </Sheet>
  );
}

/** A room's settings, in one sheet read from top to bottom. */
export function RoomSettingsSheet({
  onClose,
  ...params
}: Where & { onClose: () => void }) {
  const { t } = useTranslation(["manage", "common"]);
  const stored = useRoomSettings(params.roomId);
  const people = usePeople(params.workspaceId);
  if (stored.data && people) {
    return (
      <Loaded
        key={params.roomId}
        {...params}
        people={people}
        stored={stored.data}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet title={t("manage:roomTitle")} onClose={onClose}>
      <p className="m-none" role="status">
        {stored.error ? errorText(stored.error) : t("common:loading")}
      </p>
    </Sheet>
  );
}
