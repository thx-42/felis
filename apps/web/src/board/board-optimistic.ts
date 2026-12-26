import type { Board } from "@felis/shared";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Shows a change to a board at once. A poll already on its way is dropped, or
 * its older answer would put things back. Returns how to undo the change.
 */
export async function showAtOnce(
  queryClient: QueryClient,
  queryKey: QueryKey,
  change: (board: Board) => Board,
): Promise<() => void> {
  await queryClient.cancelQueries({ queryKey, exact: true });
  const before = queryClient.getQueryData<Board>(queryKey);
  if (before === undefined) return () => {};
  queryClient.setQueryData(queryKey, change(before));
  return () => {
    queryClient.setQueryData(queryKey, before);
  };
}
