import {
  type DragEndEvent,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import type { Board, BoardCard } from "@felis/shared";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  applyCardDrop,
  applyColumnDrop,
  columnDropOf,
  dropOf,
} from "./board-dnd.ts";
import { boardKey, useChangeCard, useChangeColumn } from "./board-queries.ts";

function handleDragEnd({
  event,
  board,
  workspaceId,
  queryClient,
  cardChange,
  columnChange,
}: {
  event: DragEndEvent;
  board: Board | undefined;
  workspaceId: string;
  queryClient: QueryClient;
  cardChange: ReturnType<typeof useChangeCard>;
  columnChange: ReturnType<typeof useChangeColumn>;
}) {
  const activeId = String(event.active.id);
  const overId = event.over ? String(event.over.id) : undefined;
  if (!board || overId === undefined) return;
  const key = boardKey(workspaceId, board.id);
  const before = queryClient.getQueryData<Board>(key);
  const rollback = () => {
    if (before !== undefined) queryClient.setQueryData(key, before);
  };
  const card = board.cards.find((entry) => entry.id === activeId);
  if (card) {
    const drop = dropOf(board, card.id, overId);
    if (!drop) return;
    queryClient.setQueryData(key, applyCardDrop(board, card.id, drop));
    cardChange.mutate(
      { kind: "update", cardId: card.id, body: { move: drop } },
      { onError: rollback },
    );
    return;
  }
  const column = board.columns.find((entry) => entry.id === activeId);
  if (!column) return;
  const index = columnDropOf(board, column.id, overId);
  if (index === undefined) return;
  queryClient.setQueryData(key, applyColumnDrop(board, column.id, index));
  columnChange.mutate(
    { kind: "update", columnId: column.id, body: { index } },
    { onError: rollback },
  );
}

export function useBoardDnd(workspaceId: string, board: Board | undefined) {
  const queryClient = useQueryClient();
  const cardChange = useChangeCard(workspaceId);
  const columnChange = useChangeColumn(workspaceId);
  const [draggedCard, setDraggedCard] = useState<BoardCard>();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragStart = ({ active }: DragStartEvent) =>
    setDraggedCard(board?.cards.find((card) => card.id === String(active.id)));
  const onDragEnd = (event: DragEndEvent) => {
    setDraggedCard(undefined);
    handleDragEnd({
      event,
      board,
      workspaceId,
      queryClient,
      cardChange,
      columnChange,
    });
  };
  return {
    sensors,
    draggedCard,
    onDragStart,
    onDragEnd,
    onDragCancel: () => setDraggedCard(undefined),
    cardChange,
    columnChange,
  };
}
