import { type Project, projectSetupSchema } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

/** Where a running project's first setup stands; asked again while it works (D-223). */
export function useProjectSetup(workspaceId: string, project: Project) {
  return useQuery({
    queryKey: ["project-setup", project.id],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(project.id)}/setup`,
        projectSetupSchema,
      ),
    enabled: project.state === "running",
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state === "preparing" || state === "dependencies" ? 2000 : false;
    },
  });
}
