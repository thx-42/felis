import {
  gitDiffLinesSchema,
  type ProjectSession,
  projectSessionReviewSchema,
  type SessionDiffScope,
  sessionCheckpointsSchema,
  sessionDiffSchema,
  sessionPullRequestSchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const at = (workspaceId: string, session: ProjectSession) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(session.projectId)}/sessions/${encodeURIComponent(session.id)}`;

/** The files a scope changed in a session (D-178); polled so an agent's work shows. */
export function useSessionDiff(
  workspaceId: string,
  session: ProjectSession,
  scope: SessionDiffScope,
  turn: number,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["session-review", session.id, "diff", scope, turn],
    queryFn: () =>
      api(
        `${at(workspaceId, session)}/diff?scope=${scope}&n=${turn}`,
        sessionDiffSchema,
      ),
    enabled,
    refetchInterval: 10_000,
  });
}

/** One file's diff lines, the first page. */
export function useSessionDiffLines(
  workspaceId: string,
  session: ProjectSession,
  scope: SessionDiffScope,
  turn: number,
  path: string | undefined,
) {
  return useQuery({
    queryKey: ["session-review", session.id, "lines", scope, turn, path],
    queryFn: () =>
      api(
        `${at(workspaceId, session)}/diff/lines?scope=${scope}&n=${turn}&path=${encodeURIComponent(path ?? "")}&start=0`,
        gitDiffLinesSchema,
      ),
    enabled: path !== undefined,
  });
}

/** One checkpoint per turn: the last one's number is « the last turn » (D-177). */
export function useCheckpoints(
  workspaceId: string,
  session: ProjectSession,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["session-review", session.id, "checkpoints"],
    queryFn: async () =>
      (
        await api(
          `${at(workspaceId, session)}/checkpoints`,
          sessionCheckpointsSchema,
        )
      ).checkpoints,
    enabled,
    refetchInterval: 10_000,
  });
}

/** What merging would bring, and whether it conflicts. */
export function useMergeReview(
  workspaceId: string,
  session: ProjectSession,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["session-review", session.id, "merge"],
    queryFn: () =>
      api(`${at(workspaceId, session)}/review`, projectSessionReviewSchema),
    enabled,
  });
}

/** The page that opens a pull request for the branch, or none. */
export function usePullRequest(workspaceId: string, session: ProjectSession) {
  return useQuery({
    queryKey: ["session-review", session.id, "pr"],
    queryFn: () =>
      api(`${at(workspaceId, session)}/pull-request`, sessionPullRequestSchema),
    enabled: session.state === "active" && session.branch !== null,
    staleTime: 60_000,
  });
}

function useAfterChange(workspaceId: string, session: ProjectSession) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({
      queryKey: ["session-review", session.id],
    });
    await queryClient.invalidateQueries({
      queryKey: ["session-changes", workspaceId, session.projectId],
    });
  };
}

/** Commits everything the session changed under the person's message. */
export function useCommitSession(workspaceId: string, session: ProjectSession) {
  const after = useAfterChange(workspaceId, session);
  return useMutation({
    mutationFn: (message: string) =>
      api(
        `${at(workspaceId, session)}/commit`,
        z.object({ hash: z.string() }),
        {
          method: "POST",
          body: { message },
        },
      ),
    onSuccess: after,
  });
}

export function usePushSession(workspaceId: string, session: ProjectSession) {
  const after = useAfterChange(workspaceId, session);
  return useMutation({
    mutationFn: () =>
      api(`${at(workspaceId, session)}/push`, z.object({ ok: z.boolean() }), {
        method: "POST",
        body: {},
      }),
    onSuccess: after,
  });
}

/** Merges the session into its base branch, then it is over (D-172). */
export function useMergeSession(workspaceId: string, session: ProjectSession) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dropBranch: boolean) =>
      apiVoid(`${at(workspaceId, session)}/merge`, {
        method: "POST",
        body: { dropBranch },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["project-sessions", workspaceId, session.projectId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["session-changes", workspaceId, session.projectId],
      });
    },
  });
}

/** Goes back to the files a turn left (D-177). */
export function useRestoreCheckpoint(
  workspaceId: string,
  session: ProjectSession,
) {
  const after = useAfterChange(workspaceId, session);
  return useMutation({
    mutationFn: (n: number) =>
      apiVoid(`${at(workspaceId, session)}/checkpoints/${n}/restore`, {
        method: "POST",
        body: {},
      }),
    onSuccess: after,
  });
}
