import { agentTalksSchema } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

/** The conversations between two agents of the workspace, kept fresh. */
export function useAgentTalks(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: ["agent-talks", workspaceId],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agent-talks`,
        agentTalksSchema,
      ),
    enabled,
    refetchInterval: 3_000,
  });
}
