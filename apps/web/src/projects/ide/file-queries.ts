import {
  gitStatusSchema,
  type ProjectSession,
  projectFileSchema,
  projectTreeSchema,
  sessionDiffSchema,
} from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

const base = (workspaceId: string, projectId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}`;

/** The project's files in /workspace, tracked or not ignored. */
export function useProjectTree(
  workspaceId: string,
  projectId: string,
  sessionId: string | undefined = undefined,
  enabled = true,
) {
  const query =
    sessionId === undefined ? "" : `?session=${encodeURIComponent(sessionId)}`;
  return useQuery({
    queryKey: ["project-tree", workspaceId, projectId, sessionId ?? ""],
    queryFn: () =>
      api(`${base(workspaceId, projectId)}/files${query}`, projectTreeSchema),
    enabled: enabled && workspaceId !== "" && projectId !== "",
  });
}

/** The files a session's branch changed, to mark them M in its tree. */
export function useSessionBranchFiles(
  workspaceId: string,
  session: ProjectSession | undefined,
) {
  const active = session?.state === "active";
  return useQuery({
    queryKey: ["session-review", session?.id ?? "", "diff", "branch", 1],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(session?.projectId ?? "")}/sessions/${encodeURIComponent(session?.id ?? "")}/diff?scope=branch&n=1`,
        sessionDiffSchema,
      ),
    enabled: active && workspaceId !== "" && session !== undefined,
  });
}

/** The repository's status, to mark changed files in the tree. */
export function useGitStatus(
  workspaceId: string,
  projectId: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ["git-status", workspaceId, projectId],
    queryFn: () =>
      api(`${base(workspaceId, projectId)}/git/status`, gitStatusSchema),
    enabled: enabled && workspaceId !== "" && projectId !== "",
    refetchInterval: enabled ? 10_000 : false,
  });
}

/** One file as the editor reads it. */
export function useProjectFile(
  workspaceId: string,
  projectId: string,
  path: string | undefined,
  sessionId: string | undefined = undefined,
) {
  const sessionQuery =
    sessionId === undefined ? "" : `&session=${encodeURIComponent(sessionId)}`;
  return useQuery({
    queryKey: ["project-file", workspaceId, projectId, path, sessionId ?? ""],
    queryFn: () =>
      api(
        `${base(workspaceId, projectId)}/files/content?path=${encodeURIComponent(path ?? "")}${sessionQuery}`,
        projectFileSchema,
      ),
    enabled: path !== undefined && path !== "",
  });
}
