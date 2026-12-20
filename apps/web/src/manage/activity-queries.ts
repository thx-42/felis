import {
  type ActivityKind,
  type ActivityPeriod,
  activityPageSchema,
} from "@felis/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

/** The filters of the log, as the page holds them. */
export type ActivityFilters = {
  kind: ActivityKind | undefined;
  agent: string | undefined;
  person: string | undefined;
  period: ActivityPeriod;
};

export const emptyActivityFilters: ActivityFilters = {
  kind: undefined,
  agent: undefined,
  person: undefined,
  period: "all",
};

/** The query string shared by the list and its export, without the cursor. */
export function activityParams(filters: ActivityFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.kind !== undefined) params.set("kind", filters.kind);
  if (filters.agent !== undefined) params.set("agent", filters.agent);
  if (filters.person !== undefined) params.set("person", filters.person);
  if (filters.period !== "all") params.set("period", filters.period);
  return params;
}

const activityBase = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/activity`;

export function activityPath(
  workspaceId: string,
  filters: ActivityFilters,
  cursor: string | null = null,
): string {
  const params = activityParams(filters);
  if (cursor !== null) params.set("cursor", cursor);
  const query = params.toString();
  return `${activityBase(workspaceId)}${query ? `?${query}` : ""}`;
}

export function activityExportPath(
  workspaceId: string,
  format: "csv" | "json",
  filters: ActivityFilters,
): string {
  const params = activityParams(filters);
  params.set("format", format);
  return `${activityBase(workspaceId)}/export?${params.toString()}`;
}

/** The log of a workspace, page by page, newest first. */
export function useActivity(workspaceId: string, filters: ActivityFilters) {
  return useInfiniteQuery({
    queryKey: [
      "activity",
      workspaceId,
      filters.kind ?? "",
      filters.agent ?? "",
      filters.person ?? "",
      filters.period,
    ],
    queryFn: ({ pageParam }) =>
      api(activityPath(workspaceId, filters, pageParam), activityPageSchema),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  });
}
