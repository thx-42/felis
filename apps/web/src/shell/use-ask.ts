import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { startDraft } from "../chat/use-draft.ts";
import { useOpenDm } from "../dms/queries.ts";
import { useMainAgent } from "./use-main-agent.ts";

/** Opens the main agent's conversation with a message already begun. */
export function useAsk() {
  const main = useMainAgent();
  const open = useOpenDm();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async (text: string) => {
      if (main === undefined) return;
      const { workspaceId } = main.agent;
      const { threadId } = await open.mutateAsync(main.agent.id);
      startDraft(threadId, text);
      await navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: { workspaceId, threadId },
      });
    },
  });
}
