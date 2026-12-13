import { projectEditorSchema, projectPreviewSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const previewPath = (workspaceId: string, projectId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/preview`;

/** Opens a port of a running project in the preview relay (D-170). */
export function useProjectPreview(workspaceId: string, projectId: string) {
  return useMutation({
    mutationFn: (port: number) =>
      api(previewPath(workspaceId, projectId), projectPreviewSchema, {
        method: "POST",
        body: { port },
      }),
  });
}

/**
 * Starts the project's VS Code (code-server) and opens it in the relay: it
 * answers the entry address, on an origin of its own (D-171).
 */
export function useProjectEditor(workspaceId: string, projectId: string) {
  return useMutation({
    mutationFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/editor`,
        projectEditorSchema,
        { method: "POST", body: {} },
      ),
  });
}
