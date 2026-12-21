import {
  discoveriesSchema,
  knowledgeSchema,
  libraryConfidenceSchema,
  z,
} from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";
import { base } from "./queries.ts";

const knowledgeKey = (workspaceId: string) => [
  "library",
  workspaceId,
  "documents",
  "knowledge",
];

/** The links of the library, or only around one file when `path` is given. */
export function useKnowledge(workspaceId: string, path?: string) {
  const query = path ? `?path=${encodeURIComponent(path)}` : "";
  return useQuery({
    queryKey: [...knowledgeKey(workspaceId), path ?? ""],
    queryFn: () =>
      api(`${base(workspaceId)}/knowledge${query}`, knowledgeSchema),
  });
}

/** What the library noticed: questions, near deadlines, contradictions. */
export function useDiscoveries(workspaceId: string) {
  return useQuery({
    queryKey: [...knowledgeKey(workspaceId), "discoveries"],
    refetchInterval: 30000,
    queryFn: () => api(`${base(workspaceId)}/discoveries`, discoveriesSchema),
  });
}

/** Recomputes every link from what was already read, without the model. */
export function useRebuildKnowledge(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api(`${base(workspaceId)}/knowledge`, knowledgeSchema, {
        method: "POST",
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: knowledgeKey(workspaceId) }),
  });
}

/** Puts every file of the library back in the reading line. */
export function useReadAll(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api(
        `${base(workspaceId)}/documents/retry-all`,
        z.object({ count: z.number() }),
        { method: "POST" },
      ),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ["library", workspaceId] }),
  });
}

const confidenceKey = (workspaceId: string) => [
  "library",
  workspaceId,
  "confidence",
];

/** The score from which a deduced fact or link needs no human check. */
export function useLibraryConfidence(workspaceId: string) {
  return useQuery({
    queryKey: confidenceKey(workspaceId),
    queryFn: () =>
      api(`${base(workspaceId)}/confidence`, libraryConfidenceSchema),
  });
}

/** Saves the threshold on its own, without relaunching ingestion. */
export function useSaveLibraryConfidence(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (threshold: number) =>
      api(`${base(workspaceId)}/confidence`, libraryConfidenceSchema, {
        method: "PUT",
        body: { threshold },
      }),
    onSuccess: (data) => client.setQueryData(confidenceKey(workspaceId), data),
  });
}

/** Refreshes the links once a question about them is answered. */
export function useRefreshKnowledge(workspaceId: string) {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({ queryKey: knowledgeKey(workspaceId) });
}
