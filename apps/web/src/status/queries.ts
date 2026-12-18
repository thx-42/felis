import {
  type AgentSummary,
  type HealthReport,
  healthReportSchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useAgents } from "../agents/queries.ts";
import { useOpenDm } from "../dms/queries.ts";
import { ApiError, api } from "../lib/api.ts";

const sentSchema = z.looseObject({});

export const healthKey = (workspaceId: string) => ["health", workspaceId];

/** The workspace's health; undefined when the reader may not see it (403). */
export function useHealth(workspaceId: string | undefined) {
  return useQuery({
    queryKey: healthKey(workspaceId ?? ""),
    queryFn: async (): Promise<HealthReport | undefined> => {
      try {
        return await api(
          `/api/workspaces/${encodeURIComponent(workspaceId ?? "")}/health`,
          healthReportSchema,
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) return undefined;
        throw error;
      }
    },
    enabled: workspaceId !== undefined && workspaceId !== "",
    refetchInterval: 60_000,
  });
}

/** The reader's own agent, the one asked why something is broken. */
export function usePersonalAgent(): AgentSummary | undefined {
  return useAgents().data?.agents.find((agent) => agent.personal);
}

/** Opens the private conversation with one's agent and sends the first question. */
export function useAskPersonal() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const openDm = useOpenDm();
  return useMutation({
    mutationFn: async ({
      agent,
      bodyMd,
    }: {
      agent: AgentSummary;
      bodyMd: string;
    }) => {
      const dm = await openDm.mutateAsync(agent.id);
      await api(
        `/api/threads/${encodeURIComponent(dm.threadId)}/messages`,
        sentSchema,
        { body: { bodyMd } },
      );
      return { agent, dm };
    },
    onSuccess: async ({ agent, dm }) => {
      await queryClient.invalidateQueries({ queryKey: ["dms"] });
      await navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: { workspaceId: agent.workspaceId, threadId: dm.threadId },
      });
    },
  });
}
