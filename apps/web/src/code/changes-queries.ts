import { projectSessionChangesSchema, type SessionChange } from "@felis/shared";
import { useQueries, useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const base = (workspaceId: string, projectId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/sessions/changes`;

const key = (workspaceId: string, projectId: string) => [
  "session-changes",
  workspaceId,
  projectId,
];

/** A project's grouped changes: one request, refreshed often while a race runs. */
export function useProjectChanges(
  workspaceId: string,
  projectId: string,
  options: { enabled?: boolean; refetchMs?: number } = {},
) {
  const enabled = options.enabled ?? true;
  return useQuery({
    queryKey: key(workspaceId, projectId),
    queryFn: async () =>
      (await api(base(workspaceId, projectId), projectSessionChangesSchema))
        .changes,
    enabled: enabled && workspaceId !== "" && projectId !== "",
    refetchInterval: options.refetchMs ?? false,
  });
}

/** Every project's changes in one lookup, by conversation id. */
export function useWorkspaceChanges(
  workspaceId: string,
  projectIds: readonly string[],
): Map<string, SessionChange> {
  const results = useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: key(workspaceId, projectId),
      queryFn: async () =>
        (await api(base(workspaceId, projectId), projectSessionChangesSchema))
          .changes,
      enabled: workspaceId !== "" && projectId !== "",
      refetchInterval: 15_000,
    })),
  });
  const found = new Map<string, SessionChange>();
  for (const result of results) {
    for (const change of result.data ?? []) {
      found.set(change.sessionId, change);
    }
  }
  return found;
}
