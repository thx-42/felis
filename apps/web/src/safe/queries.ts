import {
  type SafeMember,
  type SafeState,
  type SafeUnlock,
  type SaveSafeItem,
  safeChoicesSchema,
  safeContentsSchema,
  safeItemDetailSchema,
  safeMembersSchema,
  safeStateSchema,
  z,
} from "@felis/shared";
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ApiError, api, apiVoid } from "../lib/api.ts";

const stateKey = ["safe-state"];
const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/safe`;

/** Locked: nothing of the vault may stay in memory. */
export function forgetSafe(queryClient: QueryClient): void {
  queryClient.removeQueries({ queryKey: ["safe"] });
  const state = queryClient.getQueryData<SafeState>(stateKey);
  if (state !== undefined) {
    queryClient.setQueryData<SafeState>(stateKey, {
      ...state,
      unlocked: false,
      remainingMs: null,
    });
  }
  void queryClient.invalidateQueries({ queryKey: stateKey });
}

export function useSafeState() {
  return useQuery({
    queryKey: stateKey,
    queryFn: () => api("/api/safe/state", safeStateSchema),
  });
}

export function useUnlock() {
  const queryClient = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: (input: SafeUnlock) =>
      api("/api/safe/unlock", safeStateSchema, { body: input }),
    onSuccess: (state) => queryClient.setQueryData(stateKey, state),
  });
}

export async function lockSafe(queryClient: QueryClient): Promise<void> {
  // Local secrets leave before the request, even if the lock call fails.
  forgetSafe(queryClient);
  await apiVoid("/api/safe/lock", { method: "POST" }).catch(() => undefined);
}

/** Leaving the page: clear locally, and send the request that outlives it. */
export function lockOnLeave(queryClient: QueryClient): void {
  forgetSafe(queryClient);
  navigator.sendBeacon("/api/safe/lock");
}

export async function pingSafe(queryClient: QueryClient): Promise<void> {
  const state = await api("/api/safe/ping", safeStateSchema, {
    method: "POST",
  });
  queryClient.setQueryData(stateKey, state);
  if (!state.unlocked) forgetSafe(queryClient);
}

/** A vault call refused because the vault locked meanwhile. */
function lockedOut(queryClient: QueryClient, error: unknown): void {
  if (error instanceof ApiError && error.code === "SAFE_LOCKED") {
    forgetSafe(queryClient);
  }
}

/** The keys the human may pick for felis itself (D-155): no unlock, no value. */
export function useSafeChoices(workspaceId: string) {
  return useQuery({
    queryKey: ["safe-choices", workspaceId],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/safe-choices`,
        safeChoicesSchema,
      ),
    enabled: workspaceId !== "",
  });
}

export function useSafeContents(workspaceId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["safe", workspaceId, "contents"],
    queryFn: () =>
      api(base(workspaceId), safeContentsSchema).catch((error: unknown) => {
        lockedOut(queryClient, error);
        throw error;
      }),
    enabled,
  });
}

export function useSafeItem(workspaceId: string, itemId: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["safe", workspaceId, "item", itemId],
    queryFn: () =>
      api(`${base(workspaceId)}/items/${itemId}`, safeItemDetailSchema).catch(
        (error: unknown) => {
          lockedOut(queryClient, error);
          throw error;
        },
      ),
    enabled: itemId !== undefined,
  });
}

function useSafeMutation<T, R>(
  workspaceId: string,
  run: (input: T) => Promise<R>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    // What was sent holds secrets: gone with the form, not five minutes later.
    gcTime: 0,
    mutationFn: run,
    onError: (error) => lockedOut(queryClient, error),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ["safe", workspaceId] });
      await queryClient.invalidateQueries({
        queryKey: ["safe-choices", workspaceId],
      });
    },
  });
}

export function useSaveItem(workspaceId: string) {
  return useSafeMutation(
    workspaceId,
    (input: { id: string | undefined; data: SaveSafeItem }) =>
      api(
        input.id
          ? `${base(workspaceId)}/items/${input.id}`
          : `${base(workspaceId)}/items`,
        safeItemDetailSchema,
        { method: input.id ? "PUT" : "POST", body: input.data },
      ),
  );
}

/** Creates them one by one: what came through before a failure stays. */
export function useImportItems(workspaceId: string) {
  return useSafeMutation(workspaceId, async (items: SaveSafeItem[]) => {
    for (const body of items) {
      await api(`${base(workspaceId)}/items`, safeItemDetailSchema, { body });
    }
  });
}

export function useDeleteItem(workspaceId: string) {
  return useSafeMutation(workspaceId, (id: string) =>
    apiVoid(`${base(workspaceId)}/items/${id}`),
  );
}

export function useCreateSharedSafe(workspaceId: string) {
  return useSafeMutation(workspaceId, (name: string) =>
    api(`${base(workspaceId)}/safes`, z.object({ id: z.string() }), {
      body: { name },
    }),
  );
}

export function useDeleteSharedSafe(workspaceId: string) {
  return useSafeMutation(workspaceId, (id: string) =>
    apiVoid(`${base(workspaceId)}/safes/${id}`),
  );
}

export function useSafeMembers(workspaceId: string, safeId: string) {
  return useQuery({
    queryKey: ["safe", workspaceId, "members", safeId],
    queryFn: () =>
      api(`${base(workspaceId)}/safes/${safeId}/members`, safeMembersSchema),
  });
}

export function useSetSafeMembers(workspaceId: string, safeId: string) {
  return useSafeMutation(workspaceId, (members: SafeMember[]) =>
    apiVoid(`${base(workspaceId)}/safes/${safeId}/members`, {
      method: "PUT",
      body: { members },
    }),
  );
}
