import {
  handleAvailabilitySchema,
  handleSchema,
  meSchema,
  providerModelsSchema,
  providerSchema,
  z,
} from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api("/api/me", meSchema),
  });
}

export function useProviders(workspaceId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["providers", workspaceId],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/providers`,
        z.array(providerSchema),
      ),
  });
}

export function useHandleAvailability(handle: string) {
  return useQuery({
    queryKey: ["handle", handle],
    queryFn: () =>
      api(
        `/api/handles/${encodeURIComponent(handle)}`,
        handleAvailabilitySchema,
      ),
    enabled: handleSchema.safeParse(handle).success,
  });
}

export function useModels(providerId: string | undefined) {
  return useQuery({
    queryKey: ["models", providerId],
    queryFn: () =>
      api(
        `/api/providers/${encodeURIComponent(providerId ?? "")}/models`,
        providerModelsSchema,
      ),
    enabled: providerId !== undefined,
  });
}
