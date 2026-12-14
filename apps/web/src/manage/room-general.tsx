import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { Input } from "../ui/input.tsx";
import { Select } from "../ui/select.tsx";
import { columnsClass } from "./frame.tsx";
import type { RoomPageProps } from "./room-draft.ts";

const noCategory = "none";

/** The room's name, where it is listed, what it is for. */
export function RoomGeneral({ workspaceId, room, set }: RoomPageProps) {
  const { t } = useTranslation(["manage", "rooms"]);
  const categories = useSidebar(workspaceId).data?.categories ?? [];
  return (
    <div className={columnsClass}>
      <div className="flex flex-col gap-5">
        <label htmlFor="room-name" className="field label">
          {t("manage:name")}
          <Input
            id="room-name"
            value={room.name}
            maxLength={64}
            autoComplete="off"
            className="font-normal"
            onChange={(event) => set({ name: event.target.value })}
          />
        </label>
        <div className="field label">
          {t("rooms:newRoom.category")}
          <Select
            label={t("rooms:newRoom.category")}
            value={room.categoryId ?? noCategory}
            options={[
              { id: noCategory, label: t("rooms:newRoom.noCategory") },
              ...categories.map(({ id, name }) => ({ id, label: name })),
            ]}
            onChange={(id) =>
              set({ categoryId: id === noCategory ? null : id })
            }
          />
        </div>
      </div>
      <label htmlFor="room-description" className="field label">
        {t("manage:room.description")}
        <textarea
          id="room-description"
          value={room.description}
          maxLength={300}
          rows={5}
          className="textarea font-normal"
          // One line in the room's header: a line break is a space.
          onChange={(event) =>
            set({ description: event.target.value.replace(/\n/g, " ") })
          }
        />
      </label>
    </div>
  );
}
