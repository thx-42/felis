import {
  type ComputerConfig,
  type ComputerControlInput,
  type ComputerSettings,
  computerListSchema,
  computerStatusSchema,
  computerUsageSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const path = (agentId: string) =>
  `/api/agents/${encodeURIComponent(agentId)}/computer`;
export const computerKey = (agentId: string) => ["computer", agentId] as const;
/** The status of an agent's computer, shared by every observer of it. */
export const computerQuery = (agentId: string) => ({
  queryKey: computerKey(agentId),
  queryFn: () => api(path(agentId), computerStatusSchema),
});

const workspacePath = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/computers`;
const workspaceKey = (workspaceId: string) =>
  ["computer", "workspace", workspaceId] as const;

export function useComputer(agentId: string | undefined) {
  return useQuery({
    ...computerQuery(agentId ?? ""),
    enabled: agentId !== undefined && agentId !== "",
    // The computer starts and stops by itself: its state is read again.
    refetchInterval: 10_000,
  });
}

export function useComputerSettings(agentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ComputerSettings) =>
      api(path(agentId), computerStatusSchema, { method: "PUT", body }),
    onSuccess: (status) =>
      queryClient.setQueryData(computerKey(agentId), status),
  });
}

/** The workspace's shared computers, their holders and the line waiting. */
export function useWorkspaceComputers(workspaceId: string | undefined) {
  return useQuery({
    queryKey: workspaceKey(workspaceId ?? ""),
    queryFn: () => api(workspacePath(workspaceId ?? ""), computerListSchema),
    enabled: workspaceId !== undefined && workspaceId !== "",
    // Agents take and release computers: the line changes on its own.
    refetchInterval: 10_000,
  });
}

/** A change to a computer: the lists and each agent's own status show it. */
function useComputerChange<T>(
  request: (input: T) => { path: string; method: string; body?: unknown },
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => {
      const { path, ...init } = request(input);
      return api(path, computerListSchema, init);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["computer"] }),
  });
}

const computerPath = (computerId: string) =>
  `/api/computers/${encodeURIComponent(computerId)}`;
const seatPath = (seat: Seat) =>
  `${computerPath(seat.computerId)}/agents/${encodeURIComponent(seat.agentId)}`;

/** One agent in one computer. */
export type Seat = { computerId: string; agentId: string };

export const useAddComputer = (workspaceId: string) =>
  useComputerChange((body: ComputerConfig) => ({
    path: workspacePath(workspaceId),
    method: "POST",
    body,
  }));

export const useConfigureComputer = (computerId: string) =>
  useComputerChange((body: ComputerConfig) => ({
    path: computerPath(computerId),
    method: "PUT",
    body,
  }));

export const useRemoveComputer = () =>
  useComputerChange((computerId: string) => ({
    path: computerPath(computerId),
    method: "DELETE",
  }));

export const useSleepComputer = () =>
  useComputerChange((computerId: string) => ({
    path: `${computerPath(computerId)}/sleep`,
    method: "POST",
  }));

/** Wakes an agent, puts it to sleep, takes its screen over or gives it back. */
export const useSeatControl = () =>
  useComputerChange(({ action, ...seat }: Seat & ComputerControlInput) => ({
    path: `${seatPath(seat)}/control`,
    method: "POST",
    body: { action },
  }));

/** The same, on the computer the agent uses. */
export function useAgentControl(agentId: string | undefined) {
  const computerId = useComputer(agentId).data?.computerId;
  const control = useSeatControl();
  return {
    ...control,
    mutate({ action }: ComputerControlInput) {
      if (agentId !== undefined && computerId) {
        control.mutate({ computerId, agentId, action });
      }
    },
  };
}

/** Where noVNC connects: the server relays to the agent's screen. */
export function screenUrl(seat: Seat): string {
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${window.location.host}${seatPath(seat)}/screen`;
}

/** What each agent did in the workspace's computers, over four weeks. */
export function useComputerUsage(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["computer", "usage", workspaceId ?? ""],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId ?? "")}/computer-usage`,
        computerUsageSchema,
      ),
    enabled: workspaceId !== undefined && workspaceId !== "",
  });
}

/** Allows an agent a computer, or takes it back. */
export const useComputerRight = () =>
  useComputerChange(({ allowed, ...seat }: Seat & { allowed: boolean }) => ({
    path: seatPath(seat),
    method: "PUT",
    body: { allowed },
  }));
