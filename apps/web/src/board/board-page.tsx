import { DndContext, DragOverlay } from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
} from "@dnd-kit/sortable";
import type { Board, OrgGroup, SidebarMember } from "@felis/shared";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { NewGoalDialog } from "../goals/goal-dialogs.tsx";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { AddTask } from "./add-task.tsx";
import { CardGhost } from "./board-card-tile.tsx";
import { BoardChips } from "./board-chips.tsx";
import { BoardColumn } from "./board-column.tsx";
import { boardCollisionDetection } from "./board-dnd.ts";
import { useBoard } from "./board-queries.ts";
import { useBoardSearch } from "./board-search.ts";
import { useWorkspaceTimezone } from "./card-due.tsx";
import { CardPanel } from "./card-panel.tsx";
import { MovedToGoals } from "./moved-to-goals.tsx";
import { TasksFrame } from "./tasks-frame.tsx";
import { useBoardDnd } from "./use-board-dnd.ts";

type Dnd = ReturnType<typeof useBoardDnd>;

function Columns({
  board,
  members,
  groups,
  timezone,
  dnd,
  onOpen,
  onAdd,
}: {
  board: Board;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  timezone: string | undefined;
  dnd: Dnd;
  onOpen: (cardId: string) => void;
  onAdd: (columnId: string) => void;
}) {
  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={boardCollisionDetection(board)}
      onDragStart={dnd.onDragStart}
      onDragEnd={dnd.onDragEnd}
      onDragCancel={dnd.onDragCancel}
    >
      <div className="m-bd">
        <SortableContext
          items={board.columns.map((column) => column.id)}
          strategy={horizontalListSortingStrategy}
        >
          {board.columns.map((column) => (
            <BoardColumn
              key={column.id}
              {...{ board, column, members, groups, timezone, onOpen }}
              onAdd={() => onAdd(column.id)}
            />
          ))}
        </SortableContext>
      </div>
      <DragOverlay>
        {dnd.draggedCard ? (
          <CardGhost
            card={dnd.draggedCard}
            {...{ members, groups, timezone }}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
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

/** The board shown: a field that adds, then its columns. */
function Shown({
  workspaceId,
  board,
  dnd,
  onOpen,
}: {
  workspaceId: string;
  board: Board;
  dnd: Dnd;
  onOpen: (cardId: string) => void;
}) {
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  const timezone = useWorkspaceTimezone(workspaceId);
  const [target, setTarget] = useState<string>();
  const column =
    board.columns.find((one) => one.id === target) ?? board.columns[0];
  return (
    <>
      {column ? (
        <AddTask
          // Choosing a column brings the cursor to the field.
          key={target ?? "first"}
          column={target === undefined ? undefined : column}
          onLeave={() => setTarget(undefined)}
          onAdd={(title) =>
            dnd.cardChange.mutate({
              kind: "create",
              body: { columnId: column.id, title },
            })
          }
        />
      ) : null}
      <Columns
        {...{ board, members, groups, timezone, dnd, onOpen }}
        onAdd={setTarget}
      />
    </>
  );
}

/** The task board: columns of cards, draggable like Trello's (D-132). */
export function BoardPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("common");
  const { openCard, setOpenCard, ...choice } = useBoardSearch(workspaceId);
  const [making, setMaking] = useState(false);
  const query = useBoard(workspaceId, choice.current?.id, false);
  const board = query.data;
  const dnd = useBoardDnd(workspaceId, board);
  const error =
    choice.error ??
    query.error ??
    dnd.cardChange.error ??
    dnd.columnChange.error;
  return (
    <TasksFrame
      workspaceId={workspaceId}
      view="todo"
      onNew={() => setMaking(true)}
    >
      {error ? (
        <p role="alert" className="mb-3 text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {board && choice.current ? (
        <>
          <BoardChips
            workspaceId={workspaceId}
            boards={choice.boards}
            board={board}
            onSelect={choice.setBoard}
          />
          <Shown {...{ workspaceId, board, dnd }} onOpen={setOpenCard} />
        </>
      ) : error ? null : (
        <p className="m-emp">{t("loading")}</p>
      )}
      <OpenCard
        workspaceId={workspaceId}
        cardId={openCard}
        onClose={() => setOpenCard(undefined)}
      />
      {making ? (
        <NewGoalDialog
          workspaceId={workspaceId}
          onClose={() => setMaking(false)}
        />
      ) : null}
    </TasksFrame>
  );
}
