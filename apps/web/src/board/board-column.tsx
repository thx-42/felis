import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type {
  Board,
  BoardColumn as ColumnData,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { BoardCardTile } from "./board-card-tile.tsx";

/** One column: its name drags it, its « + » writes into it (D-132). */
export function BoardColumn({
  board,
  column,
  members,
  groups,
  timezone,
  onOpen,
  onAdd,
}: {
  board: Board;
  column: ColumnData;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  timezone: string | undefined;
  onOpen: (cardId: string) => void;
  onAdd: () => void;
}) {
  const { t } = useTranslation("rooms");
  const sortable = useSortable({ id: column.id });
  const cards = board.cards.filter((card) => card.columnId === column.id);
  return (
    <div
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={cn("m-bcol", sortable.isDragging && "opacity-60")}
    >
      <h3>
        <button
          type="button"
          {...sortable.attributes}
          {...sortable.listeners}
          title={column.description || undefined}
          aria-label={t("board.column.drag", { name: column.name })}
          className="min-w-0 flex-1 cursor-grab touch-manipulation truncate text-left"
        >
          {column.name}
        </button>
        <button
          type="button"
          className="m-badd"
          aria-label={t("board.addIn", { name: column.name })}
          onClick={onAdd}
        >
          <Icon name="plus" />
        </button>
        <span className="m-tag">{cards.length}</span>
      </h3>
      <SortableContext
        items={cards.map((card) => card.id)}
        strategy={verticalListSortingStrategy}
      >
        {cards.map((card) => (
          <BoardCardTile
            key={card.id}
            {...{ card, members, groups, timezone, onOpen }}
          />
        ))}
      </SortableContext>
    </div>
  );
}
