import { workflowConversationSchema, z } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api.ts";
import { useMainAgent } from "../shell/use-main-agent.ts";

const sentSchema = z.looseObject({});

/**
 * The automation's own conversation (D-415), opened with the first thing said
 * and shown beside it.
 */
export function useWorkflowTalk(workspaceId: string, workflowId: string) {
  const queryClient = useQueryClient();
  const main = useMainAgent();
  const [open, setOpen] = useState(false);
  const key = ["workflow-conversation", workspaceId, workflowId];
  const path = `/api/workspaces/${encodeURIComponent(workspaceId)}/workflows/${encodeURIComponent(workflowId)}/conversation`;
  const found = useQuery({
    queryKey: key,
    queryFn: () => api(path, workflowConversationSchema),
    // Editing a message moves it elsewhere: never shown from the cache.
    gcTime: 0,
  });
  const send = useMutation({
    mutationFn: async (input: { agentId: string; bodyMd: string }) => {
      const opened = await api(path, workflowConversationSchema, {
        body: { agentId: input.agentId },
      });
      const threadId = opened.conversation?.threadId;
      if (threadId === undefined) return;
      await api(
        `/api/threads/${encodeURIComponent(threadId)}/messages`,
        sentSchema,
        { body: { bodyMd: input.bodyMd } },
      );
      queryClient.setQueryData(key, opened);
      setOpen(true);
    },
  });
  const conversation = found.data?.conversation ?? undefined;
  return {
    conversation,
    open: open && conversation !== undefined,
    setOpen,
    send,
    mainId: main?.agent.id,
  };
}

export type WorkflowTalk = ReturnType<typeof useWorkflowTalk>;
