import {
  forkMessageSchema,
  newThreadSchema,
  threadSchema,
} from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { api, apiVoid } from "../lib/api.ts";

const encoded = encodeURIComponent;

export const newThread = (threadId: string, title?: string) =>
  api(`/api/threads/${encoded(threadId)}/new`, threadSchema, {
    body: newThreadSchema.parse(title === undefined ? {} : { title }),
  });

export const temporaryThread = (threadId: string) =>
  api(`/api/threads/${encoded(threadId)}/temporary`, threadSchema, {
    method: "POST",
  });

export const forkMessage = (messageId: string, bodyMd?: string) =>
  api(`/api/messages/${encoded(messageId)}/fork`, threadSchema, {
    body: forkMessageSchema.parse(bodyMd === undefined ? {} : { bodyMd }),
  });

export const deleteMessage = (messageId: string) =>
  apiVoid(`/api/messages/${encoded(messageId)}`);

/** Goes to a thread that was just created, once the lists know it. */
export function useEnterThread(workspaceId: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async (threadId: string, artifact?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sidebar", workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ["dms"] }),
    ]);
    await navigate({
      to: "/w/$workspaceId/t/$threadId",
      params: { workspaceId, threadId },
      search: artifact === undefined ? {} : { artifact },
    });
  };
}
