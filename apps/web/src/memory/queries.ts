import { memoriesSchema, memorySchema, type SaveMemory } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

/** Whose memories: a workspace's shared or agent scope, or a personal agent's. */
export type MemoryTarget =
  | { kind: "workspace"; workspaceId: string; owner: string | null }
  | { kind: "agent"; agentId: string };

/** The target of a memory list or entry: a personal agent's or a workspace's. */
export function memoryTarget(
  agentId: string | undefined,
  workspaceId: string,
  owner: string | null,
): MemoryTarget {
  return agentId === undefined
    ? { kind: "workspace", workspaceId, owner }
    : { kind: "agent", agentId };
}

const base = (target: MemoryTarget) =>
  target.kind === "workspace"
    ? `/api/workspaces/${encodeURIComponent(target.workspaceId)}/memories`
    : `/api/agents/${encodeURIComponent(target.agentId)}/memories`;

function keyOf(target: MemoryTarget) {
  return target.kind === "workspace"
    ? ["memories", target.workspaceId, target.owner]
    : ["agent-memories", target.agentId];
}

function refreshKey(target: MemoryTarget) {
  return target.kind === "workspace"
    ? ["memories", target.workspaceId]
    : ["agent-memories", target.agentId];
}

export function useMemories(target: MemoryTarget) {
  const owner =
    target.kind === "workspace" && target.owner !== null
      ? `?owner=${encodeURIComponent(target.owner)}`
      : "";
  return useQuery({
    queryKey: keyOf(target),
    queryFn: () => api(`${base(target)}${owner}`, memoriesSchema),
    refetchInterval: 10_000,
  });
}

function useRefresh(target: MemoryTarget) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: refreshKey(target) });
  };
}

/** Creates (no id) or changes a memory. */
export function useSaveMemory(target: MemoryTarget) {
  const refresh = useRefresh(target);
  return useMutation({
    mutationFn: (input: { id?: string; data: SaveMemory }) =>
      api(
        input.id
          ? `${base(target)}/${encodeURIComponent(input.id)}`
          : base(target),
        memorySchema,
        { method: input.id ? "PUT" : "POST", body: input.data },
      ),
    onSettled: refresh,
  });
}

export function useForgetMemory(target: MemoryTarget) {
  const refresh = useRefresh(target);
  return useMutation({
    mutationFn: (id: string) =>
      apiVoid(`${base(target)}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    onSettled: refresh,
  });
}
