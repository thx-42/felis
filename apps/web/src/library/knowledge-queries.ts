import { discoveriesSchema, knowledgeSchema, z } from "@felis/shared";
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

/** Refreshes the links once a question about them is answered. */
export function useRefreshKnowledge(workspaceId: string) {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({ queryKey: knowledgeKey(workspaceId) });
}
