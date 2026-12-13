import { useNavigate, useSearch } from "@tanstack/react-router";
import { z } from "zod";
import { useBoards } from "./board-queries.ts";

const views = ["goals", "todo"] as const;
export type TasksView = (typeof views)[number];

export const boardSearchSchema = z.object({
  /** Goals first; a board or a card in the address opens the to-do. */
  view: z.enum(views).optional().catch(undefined),
  board: z.string().optional().catch(undefined),
  /** The card open over the board: a # mention in the chat leads here. */
  card: z.string().optional().catch(undefined),
});

export function useTasksView(): TasksView {
  const { view, board, card } = boardSearchSchema.parse(
    useSearch({ strict: false }),
  );
  return view ?? (board || card ? "todo" : "goals");
}

/** The board chosen and the card open, from the address; the first board by default. */
export function useBoardSearch(workspaceId: string) {
  const navigate = useNavigate();
  const search = boardSearchSchema.parse(useSearch({ strict: false }));
  const boards = useBoards(workspaceId);
  const list = boards.data?.boards ?? [];
  const current = list.find((one) => one.id === search.board) ?? list[0];
  const go = (next: { board?: string; card?: string | undefined }) =>
    void navigate({
      to: "/w/$workspaceId/tasks",
      params: { workspaceId },
      search: (previous) => ({ ...previous, view: "todo", ...next }),
    });
  return {
    boards: list,
    current,
    error: boards.error,
    openCard: search.card,
    setOpenCard: (card: string | undefined) => go({ card }),
    setBoard: (board: string) => go({ board, card: undefined }),
  };
}
