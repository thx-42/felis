import {
  type AgentHierarchy,
  agentChangesSchema,
  agentHierarchySchema,
} from "@felis/shared";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const hierarchyKey = (agentId: string) => ["agent-hierarchy", agentId];

/** Each agent's place in the org chart, by agent id. */
export function useHierarchies(agentIds: readonly string[]) {
  const results = useQueries({
    queries: agentIds.map((agentId) => ({
      queryKey: hierarchyKey(agentId),
      queryFn: () =>
        api(
          `/api/agents/${encodeURIComponent(agentId)}/hierarchy`,
          agentHierarchySchema,
        ),
    })),
  });
  const map = new Map<string, AgentHierarchy>();
  results.forEach((result, index) => {
    const id = agentIds[index];
    if (id !== undefined && result.data) map.set(id, result.data);
  });
  return map;
}

export function useSaveHierarchy(agentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AgentHierarchy) =>
      api(
        `/api/agents/${encodeURIComponent(agentId)}/hierarchy`,
        agentHierarchySchema,
        { method: "PUT", body },
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData(hierarchyKey(agentId), saved);
    },
  });
}

export function useAgentChanges(workspaceId: string) {
  return useQuery({
    queryKey: ["agent-changes", workspaceId],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agent-changes`,
        agentChangesSchema,
      ),
    refetchInterval: 10_000,
  });
}

/** A human's answer to a chief's change: accept, decline, or undo. */
export function useAnswerChange(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      answer: "accept" | "decline" | "undo";
    }) =>
      apiVoid(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agent-changes/${encodeURIComponent(input.id)}/${input.answer}`,
        { method: "POST", body: {} },
      ),
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["agent-changes", workspaceId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["sidebar", workspaceId],
      });
      await queryClient.invalidateQueries({ queryKey: ["agent-hierarchy"] });
      // Its group and its reports went to someone else.
      await queryClient.invalidateQueries({ queryKey: ["org", workspaceId] });
      // An agent may be gone, or back with its private conversations.
      await queryClient.invalidateQueries({ queryKey: ["agents"] });
      await queryClient.invalidateQueries({ queryKey: ["dms"] });
    },
  });
}

/** Moves an agent under someone else (or nobody), the rest of its place kept. */
export function useMoveAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      agentId,
      hierarchy,
    }: {
      agentId: string;
      hierarchy: AgentHierarchy;
    }) =>
      api(
        `/api/agents/${encodeURIComponent(agentId)}/hierarchy`,
        agentHierarchySchema,
        { method: "PUT", body: hierarchy },
      ),
    onSuccess: (saved, { agentId }) => {
      queryClient.setQueryData(hierarchyKey(agentId), saved);
    },
  });
}
