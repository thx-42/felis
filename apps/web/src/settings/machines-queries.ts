import {
  installResultSchema,
  machinesSchema,
  sshMachineCreatedSchema,
  sshProbeResultSchema,
  type z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, apiVoid } from "../lib/api.ts";

type MachineList = z.infer<typeof machinesSchema>;

const machinesOf = (list: MachineList | null) => list?.machines ?? null;
const hostOf = (list: MachineList | null) => list?.hostDeviceId ?? null;

function useAdminMachines<T>(
  select: (list: MachineList | null) => T,
  enabled = true,
) {
  return useQuery({
    queryKey: ["machines", "admin"],
    enabled,
    queryFn: async (): Promise<MachineList | null> => {
      try {
        return await api("/api/instance/machines", machinesSchema);
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) return null;
        throw error;
      }
    },
    select,
    refetchInterval: 10_000,
  });
}

/** The machines for an administrator; null for anyone else (403). */
/** `enabled`: false where the answer is not needed (only a nightly offers /devtools). */
export function useMachineList(enabled = true) {
  return useAdminMachines(machinesOf, enabled);
}

/** The paired computer this server runs on, on the Mac app (D-289). */
export function useAdminHostDeviceId(): string | null {
  return useAdminMachines(hostOf).data ?? null;
}

export type SshTargetInput = {
  workspaceId: string;
  host: string;
  port: number;
  username: string;
  keyRef: string;
};

/** Connects to the server and reads its host key, system and Docker. */
export function useProbeSshMachine() {
  return useMutation({
    mutationFn: (input: SshTargetInput) =>
      api("/api/instance/machines/ssh/probe", sshProbeResultSchema, {
        body: input,
      }),
  });
}

/** Adds the machine once the human has confirmed the fingerprint. */
export function useAddSshMachine() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (
      input: SshTargetInput & { name: string; fingerprint: string },
    ) =>
      api("/api/instance/machines/ssh", sshMachineCreatedSchema, {
        body: input,
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["machines"] }),
  });
}

/** Installs felis-node on a machine already added; answers once every step is over. */
export function useInstallMachine() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (machineId: string) =>
      api(
        `/api/instance/machines/${encodeURIComponent(machineId)}/install`,
        installResultSchema,
        { method: "POST" },
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ["machines"] }),
  });
}

/** Deletes a machine; a provider's server is destroyed at its provider. */
export function useDeleteMachine() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (machineId: string) =>
      apiVoid(`/api/instance/machines/${encodeURIComponent(machineId)}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ["machines"] }),
  });
}
