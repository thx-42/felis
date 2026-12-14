import { dmResponseSchema, dmsSchema } from "@felis/shared";
import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

export const dmsQuery = queryOptions({
  queryKey: ["dms"],
  queryFn: () => api("/api/dms", dmsSchema),
});

/** All private conversations, refreshed so unread badges stay current. */
export function useDms() {
  return useQuery({ ...dmsQuery, refetchInterval: 15_000 });
}

export function useOpenDm() {
  return useMutation({
    mutationFn: (agentId: string) =>
      api(`/api/agents/${encodeURIComponent(agentId)}/dm`, dmResponseSchema, {
        body: {},
      }),
  });
}
