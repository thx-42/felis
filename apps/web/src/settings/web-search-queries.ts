import {
  type CreateWebSearchKey,
  type WebSearchKeys,
  webSearchKeySchema,
  webSearchKeysSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const keysPath = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/web-search/keys`;

/** The workspace's web search keys, in the order agents try them (D-275). */
export function useWebSearchKeys(workspaceId: string) {
  return useQuery({
    queryKey: ["web-search-keys", workspaceId],
    enabled: workspaceId !== "",
    queryFn: (): Promise<WebSearchKeys> =>
      api(keysPath(workspaceId), webSearchKeysSchema),
  });
}

export function useAddWebSearchKey(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWebSearchKey) =>
      api(keysPath(workspaceId), webSearchKeySchema, { body: input }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["web-search-keys", workspaceId] }),
  });
}

export function useDeleteWebSearchKey(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiVoid(`${keysPath(workspaceId)}/${encodeURIComponent(id)}`),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["web-search-keys", workspaceId] }),
  });
}
