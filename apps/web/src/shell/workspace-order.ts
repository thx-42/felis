import { type Me, meSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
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

/** Items ordered by `order`, keeping any unlisted ones after in their current order. */
export function orderByIds<T extends { id: string }>(
  items: readonly T[],
  order: readonly string[],
): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const listed = new Set(order);
  return [
    ...order.flatMap((id) => byId.get(id) ?? []),
    ...items.filter((item) => !listed.has(item.id)),
  ];
}

/** What is new goes on top; the rest keeps the order its person chose. */
export function sortWorkspaces<T extends { id: string }>(
  workspaces: readonly T[],
  news: Readonly<Record<string, number>>,
): T[] {
  const fresh = ({ id }: T) => (news[id] ?? 0) > 0;
  return [
    ...workspaces.filter(fresh),
    ...workspaces.filter((entry) => !fresh(entry)),
  ];
}

/** Saves the rail's order, shown at once and put back if the server refuses. */
export function useWorkspaceOrder() {
  const queryClient = useQueryClient();
  const latest = useRef(0);
  return useMutation({
    mutationFn: (workspaceIds: string[]) =>
      api("/api/me/workspace-order", meSchema, {
        method: "PUT",
        body: { workspaceIds },
      }),
    // Synchronous: awaiting here lets the tiles snap back for a frame first.
    onMutate: (workspaceIds) => {
      const ticket = ++latest.current;
      void queryClient.cancelQueries({ queryKey: ["me"] });
      const before = queryClient.getQueryData<Me>(["me"]);
      if (before !== undefined) {
        const workspaces = orderByIds(before.workspaces, workspaceIds);
        queryClient.setQueryData<Me>(["me"], { ...before, workspaces });
      }
      return { before, ticket };
    },
    onError: (_error, _ids, context) => {
      if (context?.ticket === latest.current && context.before !== undefined) {
        queryClient.setQueryData(["me"], context.before);
      }
    },
    onSuccess: (me, _ids, context) => {
      if (context?.ticket === latest.current) {
        queryClient.setQueryData(["me"], me);
      }
    },
  });
}
