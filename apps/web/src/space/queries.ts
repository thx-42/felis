import { workspaceSchema } from "@felis/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

export const spaceQuery = queryOptions({
  queryKey: ["space"],
  queryFn: () => api("/api/me/space", workspaceSchema, { body: {} }),
  staleTime: Number.POSITIVE_INFINITY,
});

/** One's own space: opened by the server the first time it is asked for. */
export function useSpace() {
  return useQuery(spaceQuery).data;
}
