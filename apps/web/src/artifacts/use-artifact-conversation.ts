import { artifactConversationSchema } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.ts";

/** Asks for the artifact's own conversation, which opens it the first time. */
export function useArtifactConversation(artifactId: string) {
  return useQuery({
    queryKey: ["artifact-conversation", artifactId],
    queryFn: () =>
      api(
        `/api/artifacts/${encodeURIComponent(artifactId)}/conversation`,
        artifactConversationSchema,
        { method: "POST" },
      ),
    // Editing a message moves it elsewhere: never shown from the cache.
    gcTime: 0,
  });
}
