import { type CodeSettings, codeSettingsViewSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const path = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/code-settings`;
const key = (workspaceId: string) => ["code-settings", workspaceId];

/** What a space decided for its code conversations. */
export function useCodeSettings(workspaceId: string) {
  return useQuery({
    queryKey: key(workspaceId),
    queryFn: () => api(path(workspaceId), codeSettingsViewSchema),
    enabled: workspaceId !== "",
  });
}

export function useSaveCodeSettings(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: CodeSettings) =>
      api(path(workspaceId), codeSettingsViewSchema, {
        method: "PUT",
        body: settings,
      }),
    onSuccess: (view) => queryClient.setQueryData(key(workspaceId), view),
  });
}
