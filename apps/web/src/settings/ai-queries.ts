import { type AiSettings, aiSettingsViewSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const path = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/ai-settings`;
const key = (workspaceId: string) => ["ai-settings", workspaceId];

/** What the space decided of its accounts: relays, defaults, limits by agent. */
export function useAiSettings(workspaceId: string) {
  return useQuery({
    queryKey: key(workspaceId),
    queryFn: () => api(path(workspaceId), aiSettingsViewSchema),
    enabled: workspaceId !== "",
  });
}

export function useSaveAiSettings(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: AiSettings) =>
      api(path(workspaceId), aiSettingsViewSchema, {
        method: "PUT",
        body: settings,
      }),
    onSuccess: (view) => queryClient.setQueryData(key(workspaceId), view),
  });
}
