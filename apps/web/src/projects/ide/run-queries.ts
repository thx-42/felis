import { projectPortsSchema, projectRunCommandSchema } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const projectUrl = (workspaceId: string, projectId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}`;

const PORTS_INTERVAL_MS = 3000;

/**
 * The command « Lancer » runs. Its key sits under the project list, so saving
 * the project's settings asks for it again.
 */
export function useRunCommand(
  workspaceId: string,
  projectId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["projects", workspaceId, projectId, "run-command"],
    queryFn: () =>
      api(
        `${projectUrl(workspaceId, projectId)}/run-command`,
        projectRunCommandSchema,
      ),
    enabled,
  });
}

/** The ports listening in the container, polled every 3 s while shown. */
export function useProjectPorts(
  workspaceId: string,
  projectId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["project-ports", workspaceId, projectId],
    queryFn: () =>
      api(`${projectUrl(workspaceId, projectId)}/ports`, projectPortsSchema),
    enabled,
    refetchInterval: enabled ? PORTS_INTERVAL_MS : false,
  });
}
