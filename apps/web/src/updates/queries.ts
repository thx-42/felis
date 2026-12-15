import {
  type Channel,
  type InstanceUpdate,
  instanceUpdateSchema,
  type UpdateState,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { desktopBridge } from "../desktop/bridge.ts";
import { ApiError, api } from "../lib/api.ts";

const instanceKey = ["updates", "instance"] as const;
const appKey = ["updates", "app"] as const;
const restMs = 60_000;
const busyMs = 2_000;

/** The instance's versions, for its administrator; null for anyone else. */
export function useInstanceUpdate() {
  return useQuery({
    queryKey: instanceKey,
    queryFn: async (): Promise<InstanceUpdate | null> => {
      try {
        return await api("/api/updates", instanceUpdateSchema);
      } catch (error) {
        // Not the administrator, or a server that has no updates.
        if (error instanceof ApiError && [403, 404].includes(error.status)) {
          return null;
        }
        throw error;
      }
    },
    refetchInterval: ({ state }) =>
      state.data && state.data.phase !== "idle" ? busyMs : restMs,
  });
}

type Ask = { path: string; method: string; body?: unknown };

function useAsk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method, body }: Ask) =>
      api(`/api/updates/${path}`, instanceUpdateSchema, {
        method,
        ...(body === undefined ? {} : { body }),
      }),
    onSuccess: (state) => queryClient.setQueryData(instanceKey, state),
  });
}

/** What the administrator may do about the instance's version. */
export function useInstanceActions() {
  const ask = useAsk();
  return {
    pending: ask.isPending,
    failed: ask.isError,
    check: () =>
      ask.mutateAsync({ path: "check", method: "POST", body: {} }).then(
        () => true,
        () => false,
      ),
    install: (when: "now" | "idle") =>
      ask.mutate({ path: "install", method: "POST", body: { when } }),
    cancel: () => ask.mutate({ path: "install", method: "DELETE" }),
    setAuto: (auto: boolean) =>
      ask.mutate({ path: "auto", method: "PUT", body: { auto } }),
    setChannel: (channel: Channel) =>
      ask.mutate({ path: "channel", method: "PUT", body: { channel } }),
    dismiss: () => ask.mutate({ path: "outcome", method: "DELETE" }),
  };
}

/** The Mac app's own version; undefined in a browser. */
export function useAppUpdate() {
  const bridge = desktopBridge();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: appKey,
    queryFn: async () => {
      if (bridge === undefined) throw new Error("desktop bridge missing");
      return bridge.update();
    },
    enabled: bridge !== undefined,
  });
  useEffect(
    () => bridge?.onUpdate((next) => queryClient.setQueryData(appKey, next)),
    [bridge, queryClient],
  );
  const check = useMutation({
    mutationFn: async () => bridge?.update(true),
    onSuccess: (next) => next && queryClient.setQueryData(appKey, next),
  });
  const install = useMutation({
    mutationFn: async () => bridge?.restartToUpdate(),
  });
  const auto = useMutation({
    mutationFn: async (on: boolean) => bridge?.setAutoUpdate(on),
    onSuccess: (next: UpdateState | undefined) =>
      next && queryClient.setQueryData(appKey, next),
  });
  const channel = useMutation({
    mutationFn: async (next: Channel) => bridge?.setUpdateChannel(next),
    onSuccess: (next: UpdateState | undefined) =>
      next && queryClient.setQueryData(appKey, next),
  });
  return {
    state: query.data,
    check: () =>
      check.mutateAsync().then(
        () => true,
        () => false,
      ),
    failed: check.isError || install.isError || auto.isError || channel.isError,
    setChannel: (next: Channel) => channel.mutate(next),
    install: () => install.mutate(),
    setAuto: (on: boolean) => auto.mutate(on),
  };
}
