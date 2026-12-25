import {
  type ProjectAgentRight,
  type ProjectLead,
  projectAgentRightsSchema,
  projectLeadSchema,
  projectThreadSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

/** An agent's writes are polled this often while the IDE shows a running project. */

const base = (workspaceId: string, projectId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/projects/${encodeURIComponent(projectId)}`;

const rightsKey = (workspaceId: string, projectId: string) => [
  "project-agents",
  workspaceId,
  projectId,
];

/** Every agent of the workspace and its right on the project (D-141). */
export function useProjectAgentRights(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: rightsKey(workspaceId, projectId),
    queryFn: () =>
      api(`${base(workspaceId, projectId)}/agents`, projectAgentRightsSchema),
  });
}

/** Gives an agent a right on the project at once; the answer is the new list. */
export function useSetProjectAgentRight(
  workspaceId: string,
  projectId: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { agentId: string; right: ProjectAgentRight }) =>
      api(
        `${base(workspaceId, projectId)}/agents/${encodeURIComponent(input.agentId)}`,
        projectAgentRightsSchema,
        { method: "PUT", body: { right: input.right } },
      ),
    onSuccess: (rights) =>
      queryClient.setQueryData(rightsKey(workspaceId, projectId), rights),
  });
}

const leadKey = (workspaceId: string, projectId: string) => [
  "project-lead",
  workspaceId,
  projectId,
];

/** Who answers in the project's conversation without being mentioned (D-168). */
export function useProjectLead(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: leadKey(workspaceId, projectId),
    queryFn: () =>
      api(`${base(workspaceId, projectId)}/lead`, projectLeadSchema),
  });
}

/** Chooses the lead at once; it may have been given the `edit` right. */
export function useSetProjectLead(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (lead: ProjectLead["lead"]) =>
      api(`${base(workspaceId, projectId)}/lead`, projectLeadSchema, {
        method: "PUT",
        body: { lead },
      }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(leadKey(workspaceId, projectId), saved);
      await queryClient.invalidateQueries({
        queryKey: rightsKey(workspaceId, projectId),
      });
    },
  });
}

/** The project's conversation (D-141): opened on the server at its first reading. */
export function useProjectThread(workspaceId: string, projectId: string) {
  return useQuery({
    queryKey: ["project-thread", workspaceId, projectId],
    queryFn: () =>
      api(`${base(workspaceId, projectId)}/thread`, projectThreadSchema, {
        method: "POST",
        body: {},
      }),
    staleTime: Number.POSITIVE_INFINITY,
  });
}
