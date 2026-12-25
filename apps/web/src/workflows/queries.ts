import {
  type SaveWorkflow,
  workflowDetailSchema,
  workflowProposalSchema,
  workflowRunsSchema,
  workflowsSchema,
  workflowTrialSchema,
} from "@felis/shared";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}`;

export function useWorkflows(workspaceId: string) {
  return useQuery({
    queryKey: ["workflows", workspaceId],
    queryFn: () => api(`${base(workspaceId)}/workflows`, workflowsSchema),
  });
}

export function useWorkflow(workspaceId: string, id: string | undefined) {
  return useQuery({
    queryKey: ["workflow", workspaceId, id],
    queryFn: () =>
      api(
        `${base(workspaceId)}/workflows/${encodeURIComponent(id ?? "")}`,
        workflowDetailSchema,
      ),
    enabled: id !== undefined,
  });
}

export function useWorkflowRuns(workspaceId: string, id: string | undefined) {
  return useQuery({
    queryKey: ["workflow-runs", workspaceId, id],
    queryFn: () =>
      api(
        `${base(workspaceId)}/workflows/${encodeURIComponent(id ?? "")}/runs`,
        workflowRunsSchema,
      ),
    enabled: id !== undefined,
    // While the latest run is in progress, follow it every two seconds.
    refetchInterval: (query) =>
      query.state.data?.runs[0]?.status === "running" ? 2_000 : false,
  });
}

/** Launches a workflow; the run happens in the background. */
export function useLaunchWorkflow(workspaceId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiVoid(
        `${base(workspaceId)}/workflows/${encodeURIComponent(id)}/launch`,
        { method: "POST", body: {} },
      ),
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["workflow-runs", workspaceId, id],
      });
      await queryClient.invalidateQueries({
        queryKey: ["workflows", workspaceId],
      });
    },
  });
}

/** A dry run: what each step finds or would do, without running anything outside. */
export function useTrialWorkflow(workspaceId: string, id: string) {
  return useMutation({
    mutationFn: () =>
      api(
        `${base(workspaceId)}/workflows/${encodeURIComponent(id)}/trial`,
        workflowTrialSchema,
        { body: {} },
      ),
  });
}

const saveKey = (workspaceId: string, id: string) => [
  "save-workflow",
  workspaceId,
  id,
];

/** Whether the graph or the switch of this workflow is being saved. */
export function useSavingWorkflow(workspaceId: string, id: string): boolean {
  return useIsMutating({ mutationKey: saveKey(workspaceId, id) }) > 0;
}

/**
 * Saves the graph and the on/off switch with the same body, from the version
 * shown (`baseUpdatedAt`): the server refuses it if another save came first.
 */
export function useSaveWorkflow(workspaceId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: saveKey(workspaceId, id),
    mutationFn: (input: SaveWorkflow) =>
      api(
        `${base(workspaceId)}/workflows/${encodeURIComponent(id)}`,
        workflowDetailSchema,
        { method: "PUT", body: input },
      ),
    // Refused as stale too: the newer version comes back to the screen.
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["workflow", workspaceId, id],
      });
      await queryClient.invalidateQueries({
        queryKey: ["workflows", workspaceId],
      });
    },
  });
}

/** Deletes it with its runs and the conversations held about it. */
export function useDeleteWorkflow(workspaceId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiVoid(`${base(workspaceId)}/workflows/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["workflows", workspaceId] }),
  });
}

export function useProposal(workspaceId: string, id: string) {
  return useQuery({
    queryKey: ["workflow-proposal", workspaceId, id],
    queryFn: () =>
      api(
        `${base(workspaceId)}/workflow-proposals/${encodeURIComponent(id)}`,
        workflowProposalSchema,
      ),
  });
}

/** Accepting saves the proposal as a workflow, turned on. */
export function useDecideProposal(workspaceId: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (decision: "accept" | "decline") => {
      const path = `${base(workspaceId)}/workflow-proposals/${encodeURIComponent(id)}/${decision}`;
      if (decision === "decline") {
        await apiVoid(path, { method: "POST", body: {} });
        return;
      }
      await api(path, workflowDetailSchema, { body: {} });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["workflow-proposal", workspaceId, id],
      });
      // The automation it changes, when it is on the screen.
      await queryClient.invalidateQueries({
        queryKey: ["workflow", workspaceId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["workflows", workspaceId],
      });
    },
  });
}
