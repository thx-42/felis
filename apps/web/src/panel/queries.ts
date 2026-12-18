import {
  accountLimitsSchema,
  agentsSchema,
  dmResponseSchema,
  type PanelNeed,
  panelSchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const okSchema = z.object({ ok: z.literal(true) });
const sentSchema = z.looseObject({});

/** Read again every few seconds while the panel shows; not while it is hidden. */
const refreshMs = 3000;

function midnight(): string {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day.toISOString();
}

export function usePanel() {
  return useQuery({
    queryKey: ["panel", "data"],
    queryFn: () =>
      api(`/api/panel?since=${encodeURIComponent(midnight())}`, panelSchema),
    refetchInterval: refreshMs,
  });
}

/** The server asks each service at most once a minute. */
export function useLimits(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["panel", "limits"],
    queryFn: () => api("/api/panel/limits", accountLimitsSchema),
    refetchInterval: 60_000,
  });
}

export function usePanelAgents() {
  return useQuery({
    queryKey: ["panel", "agents"],
    queryFn: () => api("/api/agents", agentsSchema),
    staleTime: 30_000,
  });
}

export function useDecide() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { need: PanelNeed; decision: "allow" | "deny" }) => {
      if (input.need.kind !== "approval") throw new Error("not an approval");
      const id = encodeURIComponent(input.need.call.id);
      return api(`/api/tool-calls/${id}/decision`, okSchema, {
        body: { decision: input.decision },
      });
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["panel", "data"] }),
  });
}

/** Writes to the agent in one's private conversation with it. */
export function useAsk() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { agentId: string; bodyMd: string }) => {
      const id = encodeURIComponent(input.agentId);
      const dm = await api(`/api/agents/${id}/dm`, dmResponseSchema, {
        body: {},
      });
      await api(
        `/api/threads/${encodeURIComponent(dm.threadId)}/messages`,
        sentSchema,
        { body: { bodyMd: input.bodyMd } },
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["panel", "data"] }),
  });
}
