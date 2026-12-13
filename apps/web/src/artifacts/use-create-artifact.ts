import {
  type ArtifactKind,
  artifactSummarySchema,
  type BoardFormat,
  messageSchema,
  z,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { newThread, useEnterThread } from "../app-views/branch-api.ts";
import { draftTitle } from "../code/new-session.tsx";
import { useOpenDm } from "../dms/queries.ts";
import { i18n } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";

const inThread = (threadId: string, path: string) =>
  `/api/threads/${encodeURIComponent(threadId)}/${path}`;

/** A conversation of its own with the agent, kept for a second try. */
function useOwnThread() {
  const openDm = useOpenDm();
  const opened = useRef<{ key: string; threadId: string } | null>(null);
  return async (agentId: string, title: string) => {
    const key = `${agentId}:${title}`;
    if (opened.current?.key !== key) {
      const dm = await openDm.mutateAsync(agentId);
      const thread = await newThread(dm.threadId, title);
      opened.current = { key, threadId: thread.id };
    }
    return opened.current.threadId;
  };
}

/** Asks an agent for an app or a design, then goes to the conversation. */
export function useAskForArtifact(workspaceId: string) {
  const ownThread = useOwnThread();
  const enter = useEnterThread(workspaceId);
  return useMutation({
    mutationFn: async (asked: {
      agentId: string;
      kind: ArtifactKind;
      text: string;
    }) => {
      const threadId = await ownThread(asked.agentId, draftTitle(asked.text));
      await api(inThread(threadId, "messages"), messageSchema, {
        body: {
          bodyMd: i18n.t(`artifacts:create.ask.${asked.kind}`, {
            text: asked.text,
            interpolation: { escapeValue: false },
          }),
        },
      });
      await enter(threadId);
    },
  });
}

/** Opens an empty design in the editor, its conversation beside it (D-233). */
export function useBlankDesign(workspaceId: string) {
  const client = useQueryClient();
  const ownThread = useOwnThread();
  const enter = useEnterThread(workspaceId);
  return useMutation({
    mutationFn: async (input: {
      agentId: string;
      format: BoardFormat;
      title: string;
    }) => {
      const threadId = await ownThread(input.agentId, input.title);
      const { artifact } = await api(
        inThread(threadId, "designs"),
        z.object({ artifact: artifactSummarySchema }),
        { body: { title: input.title, format: input.format } },
      );
      await client.invalidateQueries({ queryKey: ["artifacts", workspaceId] });
      await enter(threadId, artifact.id);
    },
  });
}
