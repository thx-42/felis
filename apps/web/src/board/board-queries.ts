import {
  type Board,
  boardSchema,
  boardsSchema,
  type CardDetail,
  type CreateBoard,
  type CreateCard,
  type CreateColumn,
  cardDetailSchema,
  cardIndexSchema,
  type DeleteColumn,
  type UpdateBoard,
  type UpdateCard,
  type UpdateColumn,
} from "@felis/shared";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const root = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/board`;
const boards = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/boards`;
export const boardKey = (
  workspaceId: string,
  boardId: string,
  archived = false,
) => ["board", workspaceId, boardId, archived];
const boardsKey = (workspaceId: string) => ["boards", workspaceId];
export const cardKey = (workspaceId: string, cardId: string) => [
  "board-card",
  workspaceId,
  cardId,
];

/** Changes on their way to a board: it is not polled meanwhile. */
const changeKey = (workspaceId: string) => ["board-change", workspaceId];

/** The boards of the workspace, « Général » first (D-133). */
export function useBoards(workspaceId: string) {
  return useQuery({
    queryKey: boardsKey(workspaceId),
    queryFn: () => api(boards(workspaceId), boardsSchema),
  });
}

/** A board, refreshed often: agents move cards without anyone clicking (D-132). */
export function useBoard(
  workspaceId: string,
  boardId: string | undefined,
  archived = false,
) {
  // A poll answered before a move is saved would put the card back.
  const changing = useIsMutating({ mutationKey: changeKey(workspaceId) }) > 0;
  return useQuery({
    queryKey: boardKey(workspaceId, boardId ?? "", archived),
    queryFn: () =>
      api(
        `${boards(workspaceId)}/${encodeURIComponent(boardId ?? "")}${archived ? "?archived=1" : ""}`,
        boardSchema,
      ),
    enabled: boardId !== undefined,
    refetchInterval: changing ? false : 3_000,
  });
}

export type BoardChange =
  | { kind: "create"; body: CreateBoard }
  | { kind: "update"; boardId: string; body: UpdateBoard }
  | { kind: "delete"; boardId: string };

function boardRequest(workspaceId: string, change: BoardChange) {
  if (change.kind === "create") {
    return api(boards(workspaceId), boardsSchema, {
      method: "POST",
      body: change.body,
    });
  }
  const path = `${boards(workspaceId)}/${encodeURIComponent(change.boardId)}`;
  return change.kind === "update"
    ? api(path, boardsSchema, { method: "PATCH", body: change.body })
    : api(path, boardsSchema, { method: "DELETE" });
}

/** Adds, renames or deletes a board; the answer is the list of boards. */
export function useChangeBoard(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: BoardChange) => boardRequest(workspaceId, change),
    onSuccess: (list) => {
      queryClient.setQueryData(boardsKey(workspaceId), list);
      return queryClient.invalidateQueries({
        queryKey: ["card-index", workspaceId],
      });
    },
  });
}

export function useCard(workspaceId: string, cardId: string | undefined) {
  return useQuery({
    queryKey: cardKey(workspaceId, cardId ?? ""),
    queryFn: () =>
      api(
        `${root(workspaceId)}/cards/${encodeURIComponent(cardId ?? "")}`,
        cardDetailSchema,
      ),
    enabled: cardId !== undefined,
    refetchInterval: 3_000,
  });
}

export type ColumnChange =
  | { kind: "create"; boardId: string; body: CreateColumn }
  | { kind: "update"; columnId: string; body: UpdateColumn }
  | { kind: "delete"; columnId: string; body: DeleteColumn };

function columnRequest(workspaceId: string, change: ColumnChange) {
  if (change.kind === "create") {
    const path = `${boards(workspaceId)}/${encodeURIComponent(change.boardId)}`;
    return api(`${path}/columns`, boardSchema, {
      method: "POST",
      body: change.body,
    });
  }
  const path = `${root(workspaceId)}/columns/${encodeURIComponent(change.columnId)}`;
  return api(path, boardSchema, {
    method: change.kind === "update" ? "PATCH" : "DELETE",
    body: change.body,
  });
}

/** Adds, renames, describes, moves or deletes a column; the answer is the board. */
export function useChangeColumn(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: changeKey(workspaceId),
    mutationFn: (change: ColumnChange) => columnRequest(workspaceId, change),
    onSuccess: (board: Board) =>
      queryClient.setQueryData(boardKey(workspaceId, board.id), board),
  });
}

export type CardChange =
  | { kind: "create"; body: CreateCard }
  | { kind: "update"; cardId: string; body: UpdateCard }
  | { kind: "comment"; cardId: string; body: { body: string } };

function cardRequest(workspaceId: string, change: CardChange) {
  if (change.kind === "create") {
    return api(`${root(workspaceId)}/cards`, cardDetailSchema, {
      method: "POST",
      body: change.body,
    });
  }
  const path = `${root(workspaceId)}/cards/${encodeURIComponent(change.cardId)}`;
  return change.kind === "update"
    ? api(path, cardDetailSchema, { method: "PATCH", body: change.body })
    : api(`${path}/comments`, cardDetailSchema, {
        method: "POST",
        body: change.body,
      });
}

/** Any change to a card; the board and the card are read again. */
export function useChangeCard(workspaceId: string) {
  const queryClient = useQueryClient();
  const mutationKey = [...changeKey(workspaceId), "card"];
  return useMutation({
    mutationKey,
    // One after the other, in the order of the clicks.
    scope: { id: mutationKey.join() },
    mutationFn: (change: CardChange) => cardRequest(workspaceId, change),
    // Shown at once: the next click starts from this one, not from before it.
    onMutate: (change) => {
      if (change.kind !== "update") return;
      const { description, assignees, dueDate } = change.body;
      queryClient.setQueryData<CardDetail>(
        cardKey(workspaceId, change.cardId),
        (card) =>
          card && {
            ...card,
            ...(description !== undefined && { description }),
            ...(assignees !== undefined && { assignees }),
            ...(dueDate !== undefined && { dueDate }),
          },
      );
    },
    onError: (_error, change) => {
      if (change.kind === "create") return;
      return queryClient.invalidateQueries({
        queryKey: cardKey(workspaceId, change.cardId),
      });
    },
    onSuccess: (card) => {
      // An answer older than a click still leaving would undo it on screen.
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.setQueryData(cardKey(workspaceId, card.id), card);
      }
      return queryClient.invalidateQueries({
        queryKey: ["board", workspaceId],
      });
    },
  });
}

export function useDeleteCard(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cardId: string) =>
      api(
        `${root(workspaceId)}/cards/${encodeURIComponent(cardId)}`,
        boardSchema,
        { method: "DELETE" },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["board", workspaceId] }),
  });
}

/** Every card not archived: the # menu of the chat names them (D-133). */
export function useCardIndex(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["card-index", workspaceId],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId ?? "")}/cards`,
        cardIndexSchema,
      ),
    enabled: workspaceId !== undefined && workspaceId !== "",
    refetchInterval: 15_000,
  });
}
