import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { Box } from "../kit/bits.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { Select } from "../ui/select.tsx";
import type { RoomPageProps } from "./room-draft.ts";

const noCategory = "none";

/** The room's name, where it is listed, what it is for. */
export function RoomGeneral({ workspaceId, room, set }: RoomPageProps) {
  const { t } = useTranslation(["manage", "rooms"]);
  const categories = useSidebar(workspaceId).data?.categories ?? [];
  return (
    <Box>
      <FieldRow title={t("manage:name")} htmlFor="room-name">
        <input
          id="room-name"
          value={room.name}
          maxLength={64}
          autoComplete="off"
          onChange={(event) => set({ name: event.target.value })}
        />
      </FieldRow>
      <Row
        title={t("rooms:newRoom.category")}
        aside={
          <Select
            className="m-stsel"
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
        }
      />
      <FieldRow
        tall
        title={t("manage:room.description")}
        htmlFor="room-description"
      >
        <textarea
          id="room-description"
          value={room.description}
          maxLength={300}
          rows={3}
          // One line in the room's header: a line break is a space.
          onChange={(event) =>
            set({ description: event.target.value.replace(/\n/g, " ") })
          }
        />
      </FieldRow>
    </Box>
  );
}
