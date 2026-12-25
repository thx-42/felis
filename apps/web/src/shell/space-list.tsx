import {
  DndContext,
  type DragEndEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Workspace } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { Icon } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { SpaceTile } from "./faces.tsx";
import { moveId, useWorkspaceOrder } from "./workspace-order.ts";

function SharedRow({
  space,
  here,
  news,
  onOpen,
}: {
  space: Workspace;
  here: boolean;
  news: number;
  onOpen: () => void;
}) {
  const { t } = useTranslation("shell");
  const sortable = useSortable({ id: space.id });
  const rooms = useSidebar(space.id).data?.rooms.length;
  return (
    <li
      ref={sortable.setNodeRef}
      {...sortable.listeners}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={cn("m-spl", sortable.isDragging && "m-drag")}
    >
      <RowButton
        strong
        chevron={false}
        lead={<SpaceTile space={space} size={38} />}
        title={space.name}
        text={rooms === undefined ? null : t("spaces.rooms", { count: rooms })}
        aside={
          <>
            {news > 0 ? <span className="m-n">{news}</span> : null}
            {here ? <Icon name="ok" className="text-accent" /> : null}
          </>
        }
        onClick={onOpen}
      />
    </li>
  );
}

/** The shared spaces. Dragging one, after a held touch on a phone, sets the order kept. */
export function SpaceList({
  spaces,
  news,
  here,
  onOpen,
}: {
  spaces: readonly Workspace[];
  news: Readonly<Record<string, number>>;
  here: string | undefined;
  onOpen: (id: string) => void;
}) {
  const all = useMe().data?.workspaces ?? [];
  const order = useWorkspaceOrder();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A plain swipe still scrolls the sheet.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
  );
  const drop = ({ active, over }: DragEndEvent) => {
    if (over === null || over.id === active.id) return;
    const ids = all.map(({ id }) => id);
    order.mutate(moveId(ids, String(active.id), String(over.id)));
  };
  return (
    <DndContext sensors={sensors} onDragEnd={drop}>
      <SortableContext
        items={spaces.map(({ id }) => id)}
        strategy={verticalListSortingStrategy}
      >
        {order.error ? (
          <p role="alert" className="m-err">
            {order.error.message}
          </p>
        ) : null}
        <ul className="m-box">
          {spaces.map((space) => (
            <SharedRow
              key={space.id}
              space={space}
              here={space.id === here}
              news={news[space.id] ?? 0}
              onOpen={() => onOpen(space.id)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
