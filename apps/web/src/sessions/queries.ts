import { sessionSummarySchema, sessionsSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

const encoded = encodeURIComponent;

export function useSessions(
  workspaceId: string,
  input: {
    channelId?: string | undefined;
    query: string;
    /** The one open: moving to another reads the list again. */
    at?: string | undefined;
  },
) {
  const { channelId, query, at } = input;
  const search = new URLSearchParams({
    ...(query && { q: query }),
    ...(channelId && { channel: channelId }),
  });
  return useQuery({
    queryKey: ["sessions", workspaceId, channelId ?? "", query, at ?? ""],
    queryFn: () =>
      api(
        `/api/workspaces/${encoded(workspaceId)}/sessions?${search}`,
        sessionsSchema,
      ),
    placeholderData: (previous) => previous,
  });
}

export function useSummarize(workspaceId: string, threadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api(`/api/threads/${encoded(threadId)}/summary`, sessionSummarySchema, {
        method: "POST",
      }),
    onSuccess: () =>
      Promise.all(
        [
          ["sessions", workspaceId],
          ["sidebar", workspaceId],
          ["dms"],
          ["thread", threadId],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}
