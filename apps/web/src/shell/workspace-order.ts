import { type Me, meSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

/** The ids in `ids`, with `moved` taken out and put back where `over` is. */
export function moveId(
  ids: readonly string[],
  moved: string,
  over: string,
): string[] {
  const from = ids.indexOf(moved);
  const to = ids.indexOf(over);
  if (from === -1 || to === -1 || from === to) return [...ids];
  const next = ids.filter((id) => id !== moved);
  next.splice(to, 0, moved);
  return next;
}

/** Saves the rail's order, shown at once and put back if the server refuses. */
export function useWorkspaceOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workspaceIds: string[]) =>
      api("/api/me/workspace-order", meSchema, {
        method: "PUT",
        body: { workspaceIds },
      }),
    // Synchronous: awaiting here lets the tiles snap back for a frame first.
    onMutate: (workspaceIds) => {
      void queryClient.cancelQueries({ queryKey: ["me"] });
      const before = queryClient.getQueryData<Me>(["me"]);
      if (before !== undefined) {
        const byId = new Map(before.workspaces.map((ws) => [ws.id, ws]));
        const workspaces = workspaceIds.flatMap((id) => byId.get(id) ?? []);
        queryClient.setQueryData<Me>(["me"], { ...before, workspaces });
      }
      return { before };
    },
    onError: (_error, _ids, context) => {
      if (context?.before !== undefined) {
        queryClient.setQueryData(["me"], context.before);
      }
    },
    onSuccess: (me) => queryClient.setQueryData(["me"], me),
  });
}
