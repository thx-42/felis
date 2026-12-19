import {
  type CreateGatewayConnection,
  type GatewayPreferenceInput,
  gatewayConnectionSchema,
  gatewayOverviewSchema,
  gatewayPairingSchema,
  gatewayPreferenceInputSchema,
  gatewayWhatsAppAuthSchema,
  type UpdateGatewayConnection,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../../lib/api.ts";

export const gatewayKey = (workspaceId: string) => ["gateway", workspaceId];

const okSchema = z.object({ ok: z.literal(true) });

const base = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}/gateway`;

const connectionPath = (workspaceId: string, id: string) =>
  `${base(workspaceId)}/connections/${encodeURIComponent(id)}`;

export function useGatewayOverview(workspaceId: string) {
  return useQuery({
    queryKey: gatewayKey(workspaceId),
    queryFn: () => api(base(workspaceId), gatewayOverviewSchema),
    enabled: workspaceId !== "",
    refetchInterval: 10_000,
  });
}

function useRefreshGateway(workspaceId: string) {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: gatewayKey(workspaceId) });
}

export function useCreateGatewayConnection(workspaceId: string) {
  const refresh = useRefreshGateway(workspaceId);
  return useMutation({
    mutationFn: (input: CreateGatewayConnection) =>
      api(`${base(workspaceId)}/connections`, gatewayConnectionSchema, {
        method: "POST",
        body: input,
      }),
    onSuccess: refresh,
  });
}

export function useUpdateGatewayConnection(workspaceId: string) {
  const refresh = useRefreshGateway(workspaceId);
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: UpdateGatewayConnection;
    }) =>
      api(connectionPath(workspaceId, id), gatewayConnectionSchema, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: refresh,
  });
}

export function useDeleteGatewayConnection(workspaceId: string) {
  const refresh = useRefreshGateway(workspaceId);
  return useMutation({
    mutationFn: (id: string) =>
      apiVoid(connectionPath(workspaceId, id), { method: "DELETE" }),
    onSuccess: refresh,
  });
}

export function useReconnectGatewayConnection(workspaceId: string) {
  const refresh = useRefreshGateway(workspaceId);
  return useMutation({
    mutationFn: (id: string) =>
      api(`${connectionPath(workspaceId, id)}/reconnect`, okSchema, {
        method: "POST",
      }),
    onSuccess: refresh,
  });
}

export function useWhatsAppAuth(
  workspaceId: string,
  connectionId: string | undefined,
) {
  return useQuery({
    queryKey: [...gatewayKey(workspaceId), "whatsapp-auth", connectionId ?? ""],
    queryFn: () =>
      api(
        `${connectionPath(workspaceId, connectionId ?? "")}/whatsapp-auth`,
        gatewayWhatsAppAuthSchema,
      ),
    enabled: connectionId !== undefined && connectionId !== "",
    refetchInterval: (query) => {
      const phase = query.state.data?.phase;
      return phase === "connected" || phase === "error" ? false : 2000;
    },
  });
}

export function useCreatePairingCode(workspaceId: string) {
  return useMutation({
    mutationFn: (connectionId: string) =>
      api(
        `${connectionPath(workspaceId, connectionId)}/pair`,
        gatewayPairingSchema,
        { method: "POST" },
      ),
  });
}

export function useInviteGatewayGuest(workspaceId: string) {
  return useMutation({
    mutationFn: (connectionId: string) =>
      api(
        `${connectionPath(workspaceId, connectionId)}/guests`,
        gatewayPairingSchema,
        { method: "POST", body: {} },
      ),
  });
}

export function useRevokeGatewayGuest(workspaceId: string) {
  const refresh = useRefreshGateway(workspaceId);
  return useMutation({
    mutationFn: ({
      connectionId,
      guestId,
    }: {
      connectionId: string;
      guestId: string;
    }) =>
      api(
        `${connectionPath(workspaceId, connectionId)}/guests/${encodeURIComponent(guestId)}`,
        okSchema,
        { method: "DELETE" },
      ),
    onSuccess: refresh,
  });
}

export function useUnlinkGatewayMember(workspaceId: string) {
  const refresh = useRefreshGateway(workspaceId);
  return useMutation({
    mutationFn: ({
      connectionId,
      memberId,
    }: {
      connectionId: string;
      memberId: string;
    }) =>
      apiVoid(
        `${connectionPath(workspaceId, connectionId)}/links/${encodeURIComponent(memberId)}`,
        { method: "DELETE" },
      ),
    onSuccess: refresh,
  });
}

export function useSetGatewayPreference(workspaceId: string) {
  const refresh = useRefreshGateway(workspaceId);
  return useMutation({
    mutationFn: (input: GatewayPreferenceInput) =>
      api(`${base(workspaceId)}/preference`, okSchema, {
        method: "PUT",
        body: gatewayPreferenceInputSchema.parse(input),
      }),
    onSuccess: refresh,
  });
}
