import type { AgentSummary } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useOpenDm } from "../dms/queries.ts";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";

/** Opens the private conversation one has with an agent. */
export function useSendAgentDm() {
  const openDm = useOpenDm();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const send = useMutation({
    mutationFn: async (agent: Pick<AgentSummary, "id" | "workspaceId">) => {
      const { threadId } = await openDm.mutateAsync(agent.id);
      await queryClient.invalidateQueries({ queryKey: ["dms"] });
      await navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: { workspaceId: agent.workspaceId, threadId },
      });
    },
  });
  const { error } = send;
  return {
    send: send.mutate,
    pending: send.isPending,
    error:
      error === null
        ? undefined
        : error instanceof ApiError
          ? error.message
          : i18n.t("agents:list.dmError"),
  };
}
