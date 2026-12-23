import {
  type CreateProjectSession,
  type ProjectSession,
  projectSessionSchema,
  type SessionMode,
  type SessionResponder,
  z,
} from "@felis/shared";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const listSchema = z.object({ sessions: z.array(projectSessionSchema) });

const base = (workspaceId: string, projectId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}/sessions`;

const key = (workspaceId: string, projectId: string) => [
  "project-sessions",
  workspaceId,
  projectId,
];

/** A project's sessions, newest first (D-172); polled slowly so a finished one shows. */
export function useProjectSessions(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: key(workspaceId, projectId),
    queryFn: async () =>
      (await api(base(workspaceId, projectId), listSchema)).sessions,
    enabled: workspaceId !== "" && projectId !== "",
    refetchInterval: 20_000,
  });
}

/** Every project's sessions in one list, newest first, for the code page. */
export function useWorkspaceSessions(
  workspaceId: string,
  projectIds: readonly string[],
) {
  const results = useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: key(workspaceId, projectId),
      queryFn: async () =>
        (await api(base(workspaceId, projectId), listSchema)).sessions,
      enabled: workspaceId !== "" && projectId !== "",
      refetchInterval: 20_000,
    })),
  });
  return results
    .flatMap((result) => result.data ?? [])
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Opens a session; the list refreshes and the new one is the answer. */
export function useCreateSession(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProjectSession) =>
      api(base(workspaceId, projectId), projectSessionSchema, {
        method: "POST",
        body,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: key(workspaceId, projectId) }),
  });
}

/** /new inside a session: another one with the same settings (D-184). */
export function useNextSession(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (from: ProjectSession) =>
      api(
        `${base(workspaceId, projectId)}/${from.id}/next`,
        projectSessionSchema,
        {
          method: "POST",
          body: {},
        },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: key(workspaceId, projectId) }),
  });
}

const sessionPath = (workspaceId: string, session: ProjectSession) =>
  `${base(workspaceId, session.projectId)}/${encodeURIComponent(session.id)}`;

/** After a change to a session, its list and what it shows are read again. */
function useRefreshSession(workspaceId: string, session: ProjectSession) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({
      queryKey: key(workspaceId, session.projectId),
    });
    await queryClient.invalidateQueries({
      queryKey: ["session-review", session.id],
    });
  };
}

/** Who answers from now on: its agent, or a bare model (D-175). */
export function useSetResponder(workspaceId: string, session: ProjectSession) {
  const refresh = useRefreshSession(workspaceId, session);
  return useMutation({
    mutationFn: (responder: SessionResponder) =>
      api(
        `${sessionPath(workspaceId, session)}/responder`,
        projectSessionSchema,
        {
          method: "PUT",
          body: responder,
        },
      ),
    onSuccess: refresh,
  });
}

/** What the session may do without asking (D-176). */
export function useSetMode(workspaceId: string, session: ProjectSession) {
  const refresh = useRefreshSession(workspaceId, session);
  return useMutation({
    mutationFn: (mode: SessionMode) =>
      api(`${sessionPath(workspaceId, session)}/mode`, projectSessionSchema, {
        method: "PUT",
        body: { mode },
      }),
    onSuccess: refresh,
  });
}

/** Ends a conversation, dropping its branch when asked (existing close route). */
export function useCloseSessions(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { session: ProjectSession; dropBranch: boolean }) =>
      apiVoid(
        `${base(workspaceId, input.session.projectId)}/${encodeURIComponent(input.session.id)}/close`,
        { method: "POST", body: { dropBranch: input.dropBranch } },
      ),
    onSuccess: async (_data, input) => {
      await queryClient.invalidateQueries({
        queryKey: key(workspaceId, input.session.projectId),
      });
      await queryClient.invalidateQueries({
        queryKey: ["session-changes", workspaceId, input.session.projectId],
      });
    },
  });
}
