import {
  gitBranchesSchema,
  type Project,
  projectRecentFilesSchema,
} from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const base = (workspaceId: string, projectId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}`;

/** The files lately modified: offered when the « + » opens, never polled. */
export function useRecentFiles(
  workspaceId: string,
  project: Project,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["recent-files", project.id],
    queryFn: async () =>
      (
        await api(
          `${base(workspaceId, project.id)}/recent-files`,
          projectRecentFilesSchema,
        )
      ).files,
    enabled: enabled && project.state === "running",
    staleTime: 0,
  });
}

/** The project's local branches, for a conversation to pick up. */
export function useBranches(workspaceId: string, project: Project) {
  return useQuery({
    queryKey: ["git-branches", project.id],
    queryFn: () =>
      api(`${base(workspaceId, project.id)}/git/branches`, gitBranchesSchema),
    enabled: project.state === "running",
  });
}
