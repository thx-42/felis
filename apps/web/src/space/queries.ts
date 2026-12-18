import { workspaceSchema } from "@felis/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";
import { detectedTimeZone } from "../onboarding/form.ts";

export const spaceQuery = queryOptions({
  queryKey: ["space"],
  // Opened the first time: in the human's own time zone, not UTC.
  queryFn: () =>
    api("/api/me/space", workspaceSchema, {
      body: { timezone: detectedTimeZone() },
    }),
  staleTime: Number.POSITIVE_INFINITY,
});

/** One's own space: opened by the server the first time it is asked for. */
export function useSpace() {
  return useQuery(spaceQuery).data;
}
