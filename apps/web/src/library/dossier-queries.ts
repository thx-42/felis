import { type DossierEvent, dossierReportSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiVoid } from "../lib/api.ts";
import { base } from "./queries.ts";

const dossiersKey = (workspaceId: string) => [
  "library",
  workspaceId,
  "dossiers",
];

export type DossierReview =
  | { decision: "confirm" | "reject" }
  | { decision: "correct"; event: DossierEvent };

/** Every dossier of a workspace's library, its balances, metrics and anomalies. */
export function useDossiers(workspaceId: string) {
  return useQuery({
    queryKey: dossiersKey(workspaceId),
    refetchInterval: 60000,
    queryFn: () => api(`${base(workspaceId)}/dossiers`, dossierReportSchema),
  });
}

/** Confirms, rejects or corrects one event; managers only on the server. */
export function useReviewDossier(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; review: DossierReview }) =>
      apiVoid(`${base(workspaceId)}/dossiers/${encodeURIComponent(input.id)}`, {
        method: "PUT",
        body: input.review,
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: dossiersKey(workspaceId) }),
  });
}
