import { DndContext, DragOverlay } from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
} from "@dnd-kit/sortable";
import type { Board, OrgGroup, SidebarMember } from "@felis/shared";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { BoardBar } from "./board-bar.tsx";
import { ArchivedCards, CardGhost } from "./board-card-tile.tsx";
import { AddColumn, BoardColumn } from "./board-column.tsx";
import { boardCollisionDetection } from "./board-dnd.ts";
import { useBoard } from "./board-queries.ts";
import { useBoardSearch } from "./board-search.ts";
import { BoardSwitcher } from "./board-switcher.tsx";
import { CardPanel } from "./card-panel.tsx";
import { ColumnDeleteDialog, ColumnEditDialog } from "./column-dialogs.tsx";
import { MovedToGoals } from "./moved-to-goals.tsx";
import { TasksBar } from "./tasks-bar.tsx";
import { useBoardDnd } from "./use-board-dnd.ts";

function ActiveBoard({
  board,
  members,
  groups,
  dnd,
  onOpen,
  onEdit,
  onDelete,
}: {
  board: Board;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  dnd: ReturnType<typeof useBoardDnd>;
  onOpen: (cardId: string) => void;
  onEdit: (columnId: string) => void;
  onDelete: (columnId: string) => void;
}) {
  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={boardCollisionDetection(board)}
      onDragStart={dnd.onDragStart}
      onDragEnd={dnd.onDragEnd}
      onDragCancel={dnd.onDragCancel}
    >
      <div className="flex min-h-0 flex-1 items-start gap-4 overflow-x-auto px-7 py-6">
        <SortableContext
          items={board.columns.map((column) => column.id)}
          strategy={horizontalListSortingStrategy}
        >
          {board.columns.map((column) => (
            <BoardColumn
              key={column.id}
              board={board}
              column={column}
              members={members}
              groups={groups}
              onOpen={onOpen}
              onEdit={() => onEdit(column.id)}
              onDelete={() => onDelete(column.id)}
              onAddCard={(columnId, title) =>
                dnd.cardChange.mutate({
                  kind: "create",
                  body: { columnId, title },
                })
              }
            />
          ))}
        </SortableContext>
        <AddColumn
          pending={dnd.columnChange.isPending}
          onCreate={(name) =>
            dnd.columnChange.mutate({
              kind: "create",
              boardId: board.id,
              body: { name, description: "" },
            })
          }
        />
      </div>
      <DragOverlay>
        {dnd.draggedCard ? (
          <CardGhost card={dnd.draggedCard} members={members} groups={groups} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Shown while the board loads, or why it did not. */
function BoardLoading({ error }: { error: Error | null }) {
  const { t } = useTranslation(["rooms", "common"]);
  return (
    <p className="t3 p-7 text-[13px]">
      {error ? errorText(error) : t("common:loading")}
    </p>
  );
}

/** The dialog to describe a column, or to delete one. */
function ColumnDialogs({
  workspaceId,
  board,
  editing,
  deleting,
  onClose,
}: {
  workspaceId: string;
  board: Board;
  editing: string | undefined;
  deleting: string | undefined;
  onClose: () => void;
}) {
  const editColumn = board.columns.find((column) => column.id === editing);
  const deleteColumn = board.columns.find((column) => column.id === deleting);
  if (editColumn) {
    return (
      <ColumnEditDialog
        workspaceId={workspaceId}
        column={editColumn}
        onClose={onClose}
      />
    );
  }
  return deleteColumn ? (
    <ColumnDeleteDialog
      workspaceId={workspaceId}
      board={board}
      column={deleteColumn}
      onClose={onClose}
    />
  ) : null;
}

/** The archived cards of the board, each with « Restore ». */
function ArchivedBoard({
  board,
  dnd,
}: {
  board: Board;
  dnd: ReturnType<typeof useBoardDnd>;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <ArchivedCards
        board={board}
        busy={dnd.cardChange.isPending}
        onRestore={(cardId) =>
          dnd.cardChange.mutate({
            kind: "update",
            cardId,
            body: { archived: false },
          })
        }
      />
    </div>
  );
}

/** The card open over the board, and where it went once made a goal. */
function OpenCard({
  workspaceId,
  cardId,
  onClose,
}: {
  workspaceId: string;
  cardId: string | undefined;
  onClose: () => void;
}) {
  const [moved, setMoved] = useState(false);
  const hide = useCallback(() => setMoved(false), []);
  return (
    <>
      {cardId === undefined ? null : (
        <CardPanel
          // A draft belongs to its card: another card starts clean.
          key={cardId}
          workspaceId={workspaceId}
          cardId={cardId}
          onGoal={() => {
            onClose();
            setMoved(true);
          }}
          onClose={onClose}
        />
      )}
      {moved ? <MovedToGoals workspaceId={workspaceId} onClose={hide} /> : null}
    </>
  );
}

/** The task board: columns of cards, draggable like Trello's (D-132). */
export function BoardPage({ workspaceId }: { workspaceId: string }) {
  const { openCard, setOpenCard, ...choice } = useBoardSearch(workspaceId);
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const query = useBoard(workspaceId, choice.current?.id, archived);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  const dnd = useBoardDnd(workspaceId, query.data);
  const board = query.data;
  if (!board || !choice.current) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <TasksBar workspaceId={workspaceId} view="todo" />
        <BoardLoading error={choice.error ?? query.error} />
      </div>
    );
  }
  const error = query.error ?? dnd.cardChange.error ?? dnd.columnChange.error;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BoardBar
        workspaceId={workspaceId}
        switcher={
          <BoardSwitcher
            workspaceId={workspaceId}
            boards={choice.boards}
            current={choice.current}
            cards={board.cards.length}
            onSelect={choice.setBoard}
          />
        }
        count={board.cards.length}
        archived={archived}
        error={error}
        onToggle={() => setArchived(!archived)}
      />
      <div className="relative flex min-h-0 flex-1 flex-col">
        {archived ? (
          <ArchivedBoard board={board} dnd={dnd} />
        ) : (
          <ActiveBoard
            board={board}
            members={members}
            groups={groups}
            dnd={dnd}
            onOpen={setOpenCard}
            onEdit={setEditing}
            onDelete={setDeleting}
          />
        )}
        <OpenCard
          workspaceId={workspaceId}
          cardId={openCard}
          onClose={() => setOpenCard(undefined)}
        />
      </div>
      <ColumnDialogs
        workspaceId={workspaceId}
        board={board}
        editing={editing}
        deleting={deleting}
        onClose={() => {
          setEditing(undefined);
          setDeleting(undefined);
        }}
      />
    </div>
  );
}
