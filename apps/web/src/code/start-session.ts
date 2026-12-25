import {
  messageSchema,
  type Project,
  type ProjectSession,
  type SessionResponder,
} from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { sendFile } from "../chat/uploads.ts";
import { api } from "../lib/api.ts";
import {
  useProjectAgentRights,
  useProjectLead,
} from "../projects/agent-queries.ts";
import { useStartProject } from "../projects/queries.ts";
import { useCodeSettings } from "../settings/code-queries.ts";
import type { BranchChoice } from "./draft-box.tsx";
import {
  agentDraft,
  draftOf,
  type ResponderDraft,
  responderOf,
} from "./responder-picker.tsx";
import { useCreateSession } from "./sessions-queries.ts";

const savedDrafts = new Map<string, string>();

/** A draft kept while one leaves a new session, keyed by project and card. */
export function useSavedDraft(key: string) {
  const [typed, setTypedState] = useState<string | undefined>(() =>
    savedDrafts.get(key),
  );
  const setTyped = (value: string) => {
    if (value.trim() === "") savedDrafts.delete(key);
    else savedDrafts.set(key, value);
    setTypedState(value);
  };
  const clear = () => savedDrafts.delete(key);
  return { typed, setTyped, clear };
}

/** A title from what is asked, until the first answer gives a better one. */
export function draftTitle(message: string): string {
  const line = message.trim().split("\n")[0] ?? "";
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line;
}

/** The agents that may edit the project, and the one that takes the session. */
export function useEditors(workspaceId: string, projectId: string) {
  const members = useSidebar(workspaceId).data?.members ?? [];
  const rights = useProjectAgentRights(workspaceId, projectId).data;
  const lead = useProjectLead(workspaceId, projectId).data?.lead;
  const editors = stillHere(members).filter(
    (member) =>
      member.kind === "agent" &&
      rights?.agents.some(
        (entry) => entry.agentId === member.agentId && entry.right === "edit",
      ),
  );
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const leadId = lead?.kind === "agent" ? lead.memberId : undefined;
  const agentMemberId =
    chosen ??
    editors.find((member) => member.id === leadId)?.id ??
    editors[0]?.id;
  return { editors, agentMemberId, setChosen, loaded: rights !== undefined };
}

export type Draft = {
  text: string;
  agentMemberId: string;
  ownBranch?: boolean;
  branch?: string;
  responder?: SessionResponder;
  files: File[];
  cardId: string | undefined;
};

/** Uploads the files, then says the first message in the session's thread. */
export async function sendFirstMessage(
  threadId: string,
  text: string,
  files: readonly File[],
): Promise<void> {
  const uploads = await Promise.all(
    files.map((file) => sendFile(threadId, file)),
  );
  await api(
    `/api/threads/${encodeURIComponent(threadId)}/messages`,
    messageSchema,
    {
      method: "POST",
      body: {
        bodyMd: text,
        mentions: {
          members: [],
          files: uploads.map((upload) => upload.id),
        },
      },
    },
  );
}

/** Opens the session, then says the first message in it. */
export function useStartSession(workspaceId: string, projectId: string) {
  const create = useCreateSession(workspaceId, projectId);
  // A message refused after the session opened is retried in the same one.
  const opened = useRef<ProjectSession | null>(null);
  return useMutation({
    mutationFn: async ({ text, cardId, files, ...input }: Draft) => {
      opened.current ??= await create.mutateAsync({
        ...input,
        title: draftTitle(text),
        ...(cardId === undefined ? {} : { cardId }),
      });
      const session = opened.current;
      await sendFirstMessage(session.threadId, text, files);
      opened.current = null;
      return session;
    },
  });
}

/** What is picked around the message: where, with what, and who answers. */
export function useChoices(workspaceId: string) {
  const code = useCodeSettings(workspaceId).data?.settings;
  const [branch, setBranchState] = useState<BranchChoice>({ kind: "new" });
  const [files, setFiles] = useState<File[]>([]);
  const [who, setWhoState] = useState(agentDraft);
  const touched = useRef({ branch: false, who: false });
  const applied = useRef(false);
  useEffect(() => {
    if (code === undefined || applied.current) return;
    applied.current = true;
    if (!touched.current.branch)
      setBranchState(
        code.newSessionBranch === "current"
          ? { kind: "current" }
          : { kind: "new" },
      );
    if (!touched.current.who)
      setWhoState(draftOf(code.defaultResponder ?? { kind: "agent" }));
  }, [code]);
  const setBranch = (next: BranchChoice) => {
    touched.current.branch = true;
    setBranchState(next);
  };
  const setWho = (next: ResponderDraft) => {
    touched.current.who = true;
    setWhoState(next);
  };
  const responder = responderOf(who);
  const known = code !== undefined;
  return {
    branch,
    setBranch,
    files,
    setFiles,
    who,
    setWho,
    responder,
    ownBranch:
      touched.current.branch || known ? branch.kind !== "current" : undefined,
    // Untouched, the server applies the space's own choice.
    responderToSend: touched.current.who ? responder : undefined,
  };
}

export function buildStartBody(input: {
  text: string;
  agentMemberId: string;
  branch: BranchChoice;
  ownBranch?: boolean | undefined;
  files: File[];
  cardId: string | undefined;
  responder: SessionResponder | undefined;
}) {
  const ownBranch =
    input.ownBranch ?? (input.branch.kind === "existing" ? true : undefined);
  return {
    text: input.text.trim(),
    agentMemberId: input.agentMemberId,
    ...(ownBranch === undefined ? {} : { ownBranch }),
    ...(input.branch.kind === "existing" && { branch: input.branch.name }),
    files: input.files,
    cardId: input.cardId,
    ...(input.responder !== undefined && { responder: input.responder }),
  };
}

/** Whether the composer has all it needs to open a session and send its first message. */
export function readyToStart(
  agentMemberId: string | undefined,
  responder: SessionResponder | undefined,
  text: string,
): boolean {
  return (
    agentMemberId !== undefined && responder !== undefined && text.trim() !== ""
  );
}

/** Sends the first message, turning the project on first when it is off (D-182). */
export function useStartWithPower(
  workspaceId: string,
  project: Project,
  onCreated: (session: ProjectSession) => void,
) {
  const start = useStartSession(workspaceId, project.id);
  const power = useStartProject(workspaceId);
  const busy =
    start.isPending || power.isPending || project.state === "starting";
  const failure = start.error ?? power.error;
  const submit = (draft: Draft, after?: () => void) => {
    if (busy) return;
    const open = () =>
      start.mutate(draft, {
        onSuccess: (created) => {
          after?.();
          onCreated(created);
        },
      });
    if (project.state === "running") open();
    else power.mutate(project.id, { onSuccess: open });
  };
  return { start, power, busy, failure, submit };
}
