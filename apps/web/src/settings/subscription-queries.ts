import {
  chatgptConnectionSchema,
  chatgptLoginSchema,
  providerSchema,
  subscriptionStatusSchema,
} from "@felis/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { i18n } from "../i18n/i18n.ts";
import { api, apiVoid } from "../lib/api.ts";

/** The live status of one subscription; polls while a login is pending. */
export function useSubscriptionStatus(providerId: string | undefined) {
  return useQuery({
    queryKey: ["subscription", providerId],
    queryFn: () =>
      api(
        `/api/providers/${encodeURIComponent(providerId ?? "")}/subscription`,
        subscriptionStatusSchema,
      ),
    enabled: providerId !== undefined,
    refetchInterval: (query) =>
      query.state.data?.state === "pending" ? 2000 : false,
  });
}

function invalidate(
  queryClient: QueryClient,
  workspaceId: string,
  providerId: string | undefined,
) {
  const pending = [
    queryClient.invalidateQueries({ queryKey: ["providers", workspaceId] }),
  ];
  if (providerId !== undefined) {
    pending.push(
      queryClient.invalidateQueries({ queryKey: ["subscription", providerId] }),
    );
  }
  return Promise.all(pending);
}

/** Starts the device-code login that creates a workspace's ChatGPT provider. */
export function useConnectChatgpt(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/subscriptions/chatgpt`,
        chatgptConnectionSchema,
        { body: {} },
      ),
    onSuccess: (connection) =>
      invalidate(queryClient, workspaceId, connection.providerId),
  });
}

/** Restarts a ChatGPT login on an existing provider. */
export function useRestartChatgptLogin(
  workspaceId: string,
  providerId: string | undefined,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      if (providerId === undefined) {
        throw new Error(
          i18n.t("settings:subscriptionQueries.noChatgptToRestart"),
        );
      }
      return api(
        `/api/providers/${encodeURIComponent(providerId)}/subscription/login`,
        chatgptLoginSchema,
        { method: "POST" },
      );
    },
    onSuccess: () => invalidate(queryClient, workspaceId, providerId),
  });
}

/** Signs the ChatGPT CLI out; the provider stays, disconnected. */
export function useLogoutChatgpt(
  workspaceId: string,
  providerId: string | undefined,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      if (providerId === undefined) {
        throw new Error(
          i18n.t("settings:subscriptionQueries.noChatgptToLogout"),
        );
      }
      return apiVoid(
        `/api/providers/${encodeURIComponent(providerId)}/subscription/logout`,
        { method: "POST" },
      );
    },
    onSuccess: () => invalidate(queryClient, workspaceId, providerId),
  });
}

/** Checks a Claude setup-token and creates the workspace's Claude provider. */
export function useConnectClaude(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/subscriptions/claude`,
        providerSchema,
        { body: { token } },
      ),
    onSuccess: (provider) => invalidate(queryClient, workspaceId, provider.id),
  });
}

/** Installs OpenCode's own program if needed and adds its free models. */
export function useAddFreeModels(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/subscriptions/opencode-free`,
        providerSchema,
        { body: {} },
      ),
    onSuccess: (provider) => invalidate(queryClient, workspaceId, provider.id),
  });
}

/** Removes a subscription provider and everything it keeps on the server. */
export function useRemoveProvider(workspaceId: string, providerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiVoid(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/providers/${encodeURIComponent(providerId)}`,
      ),
    onSuccess: () => invalidate(queryClient, workspaceId, providerId),
  });
}
