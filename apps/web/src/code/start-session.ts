import {
  messageSchema,
  type Project,
  type ProjectSession,
  type SessionResponder,
} from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { sendFile } from "../chat/uploads.ts";
import { api } from "../lib/api.ts";
import type { BranchChoice } from "./branch-select.tsx";
import { draftTitle } from "./draft-title.ts";
import { useCreateSession } from "./sessions-queries.ts";
import { useAwake } from "./use-awake.ts";

export type SessionRequest = {
  text: string;
  agentMemberId: string;
  branch: BranchChoice;
  responder: SessionResponder;
  files: readonly File[];
  cardId: string | undefined;
};

function creationBody(asked: SessionRequest) {
  return {
    title: draftTitle(asked.text),
    agentMemberId: asked.agentMemberId,
    ownBranch: asked.branch.kind !== "current",
    ...(asked.branch.kind === "existing" && { branch: asked.branch.name }),
    ...(asked.cardId !== undefined && { cardId: asked.cardId }),
    ...(asked.responder.kind === "model" && { responder: asked.responder }),
  };
}

/**
 * Turns the project on if it sleeps, opens the session, then says the first
 * message in it. `onSent` runs even if the person has gone elsewhere meanwhile.
 */
export function useStartSession(
  workspaceId: string,
  project: Project,
  onSent: () => void,
) {
  const create = useCreateSession(workspaceId, project.id);
  const { waking, wake } = useAwake(workspaceId);
  // A message refused after the session opened is retried in the same one.
  const opened = useRef<ProjectSession | null>(null);
  const start = useMutation({
    mutationFn: async (asked: SessionRequest) => {
      await wake(project, "repository");
      opened.current ??= await create.mutateAsync(creationBody(asked));
      const { threadId } = opened.current;
      const uploads = await Promise.all(
        asked.files.map((file) => sendFile(threadId, file)),
      );
      const files = uploads.map((upload) => upload.id);
      await api(
        `/api/threads/${encodeURIComponent(threadId)}/messages`,
        messageSchema,
        {
          method: "POST",
          body: { bodyMd: asked.text, mentions: { members: [], files } },
        },
      );
      onSent();
      return opened.current;
    },
  });
  return { start, waking };
}
