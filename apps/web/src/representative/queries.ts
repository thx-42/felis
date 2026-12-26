import {
  type DecideReportItem,
  type Representative,
  type RepresentLevel,
  representativeSchema,
  representHistorySchema,
  representReportSchema,
  type SetRepresentative,
  spacesAnswerSchema,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";

const base = "/api/representative";
const key = ["representative"] as const;

/** Who represents the reader, and what they let it do in each space. */
export function useRepresentative() {
  return useQuery({
    queryKey: [...key, "settings"],
    queryFn: () => api(base, representativeSchema),
  });
}

export function useRepresentReport() {
  return useQuery({
    queryKey: [...key, "report"],
    queryFn: () => api(`${base}/report`, representReportSchema),
    refetchInterval: 30_000,
  });
}

export function useRepresentHistory(enabled: boolean) {
  return useQuery({
    queryKey: [...key, "history"],
    queryFn: () => api(`${base}/history`, representHistorySchema),
    enabled,
  });
}

/** Both settings answer with the whole state, which replaces the one shown. */
function useSaved<T>(save: (input: T) => Promise<Representative>) {
  const queryClient = useQueryClient();
  return useMutation({
    // One after the other: the last choice is the one that stays.
    scope: { id: "representative" },
    mutationFn: save,
    onSuccess: async (saved) => {
      queryClient.setQueryData([...key, "settings"], saved);
      await queryClient.invalidateQueries({ queryKey: [...key, "report"] });
    },
  });
}

export const useSetRepresentative = () =>
  useSaved((body: SetRepresentative) =>
    api(base, representativeSchema, { method: "PUT", body }),
  );

export const useSetLevel = () =>
  useSaved((input: { workspaceId: string; level: RepresentLevel }) =>
    api(
      `${base}/places/${encodeURIComponent(input.workspaceId)}`,
      representativeSchema,
      { method: "PUT", body: { level: input.level } },
    ),
  );

/** Sends the reply as it reads now, or keeps the matter for oneself. */
export function useDecideItem(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DecideReportItem) =>
      apiVoid(`${base}/items/${encodeURIComponent(id)}`, {
        method: "POST",
        body,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useAskSpaces() {
  return useMutation({
    mutationFn: (question: string) =>
      api(`${base}/ask`, spacesAnswerSchema, {
        method: "POST",
        body: { question },
      }),
  });
}
