import {
  type ArtifactKind,
  artifactSummarySchema,
  type BoardFormat,
  messageSchema,
  threadSchema,
  z,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { draftTitle } from "../code/new-session.tsx";
import { i18n } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";

const inThread = (threadId: string, path: string) =>
  `/api/threads/${encodeURIComponent(threadId)}/${path}`;

/** A conversation to make an artifact in, kept for a second try (D-241). */
function useMakingThread(workspaceId: string) {
  const opened = useRef<{ key: string; threadId: string } | null>(null);
  return async (agentId: string, title: string) => {
    const key = `${workspaceId}:${agentId}:${title}`;
    if (opened.current?.key !== key) {
      const thread = await api(
        `/api/agents/${encodeURIComponent(agentId)}/artifact-threads`,
        threadSchema,
        { body: { title, workspaceId } },
      );
      opened.current = { key, threadId: thread.id };
    }
    return opened.current.threadId;
  };
}

/** Goes to the page where it is made, once the list knows it. */
function useEnterMaking(workspaceId: string) {
  const client = useQueryClient();
  const navigate = useNavigate();
  return async (threadId: string) => {
    await client.invalidateQueries({ queryKey: ["artifacts", workspaceId] });
    await navigate({
      to: "/w/$workspaceId/artifacts/$threadId",
      params: { workspaceId, threadId },
    });
  };
}

/**
 * The words asked for, under the form's own opening (« Crée un design : »).
 * A request copied from an earlier one already has it: it is not doubled.
 */
export function askText(kind: ArtifactKind, text: string): string {
  const openings = (["app", "design"] as const).map((each) =>
    i18n.t(`artifacts:create.ask.${each}`, { text: "" }).trim(),
  );
  let words = text.trim();
  for (;;) {
    const opening = openings.find((each) => words.startsWith(each));
    if (opening === undefined) break;
    words = words.slice(opening.length).trim();
  }
  return i18n.t(`artifacts:create.ask.${kind}`, {
    text: words,
    interpolation: { escapeValue: false },
  });
}

/** Asks an agent for an app or a design, then goes to the page it is made on. */
export function useAskForArtifact(workspaceId: string) {
  const makingThread = useMakingThread(workspaceId);
  const enter = useEnterMaking(workspaceId);
  return useMutation({
    mutationFn: async (asked: {
      agentId: string;
      kind: ArtifactKind;
      text: string;
    }) => {
      const threadId = await makingThread(
        asked.agentId,
        draftTitle(asked.text),
      );
      await api(inThread(threadId, "messages"), messageSchema, {
        body: { bodyMd: askText(asked.kind, asked.text) },
      });
      await enter(threadId);
    },
  });
}

/** Opens an empty design in the editor, its conversation beside it (D-236). */
export function useBlankDesign(workspaceId: string) {
  const makingThread = useMakingThread(workspaceId);
  const enter = useEnterMaking(workspaceId);
  return useMutation({
    mutationFn: async (input: {
      agentId: string;
      format: BoardFormat;
      title: string;
    }) => {
      const threadId = await makingThread(input.agentId, input.title);
      await api(
        inThread(threadId, "designs"),
        z.object({ artifact: artifactSummarySchema }),
        { body: { title: input.title, format: input.format } },
      );
      await enter(threadId);
    },
  });
}
