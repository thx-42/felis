import {
  messageSchema,
  type Project,
  type ProjectSession,
  type SessionResponder,
} from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { useCardIndex } from "../board/board-queries.ts";
import { sendFile } from "../chat/uploads.ts";
import { api } from "../lib/api.ts";
import {
  useProjectAgentRights,
  useProjectLead,
} from "../projects/agent-queries.ts";
import { errorText } from "../settings/errors.ts";
import { type BranchChoice, DraftBox } from "./draft-box.tsx";
import { ProjectOff } from "./project-off.tsx";
import { agentDraft, responderOf } from "./responder-picker.tsx";
import { useCreateSession } from "./sessions-queries.ts";

const savedDrafts = new Map<string, string>();

function useSavedDraft(key: string) {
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
function useEditors(workspaceId: string, projectId: string) {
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

type Draft = {
  text: string;
  agentMemberId: string;
  ownBranch: boolean;
  branch?: string;
  responder?: SessionResponder;
  files: File[];
  cardId: string | undefined;
};

/** Opens the session, then says the first message in it. */
function useStartSession(workspaceId: string, projectId: string) {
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
      const { threadId } = opened.current;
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
      return opened.current;
    },
  });
}

/** What is picked around the message: where, with what, and who answers. */
function useChoices() {
  const [branch, setBranch] = useState<BranchChoice>({ kind: "new" });
  const [files, setFiles] = useState<File[]>([]);
  const [who, setWho] = useState(agentDraft);
  return {
    branch,
    setBranch,
    files,
    setFiles,
    who,
    setWho,
    responder: responderOf(who),
  };
}

/** What the page asks, and the switch of a project that is still off. */
function DraftHeading({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
      <h2 className="h1">{t("code.draft.heading")}</h2>
      <p className="t3 text-sm">{t("code.draft.hint")}</p>
      {project.state === "running" ? null : (
        <div className="flex flex-col pt-4">
          <ProjectOff workspaceId={workspaceId} projectId={project.id} />
        </div>
      )}
    </div>
  );
}

function buildStartBody(input: {
  text: string;
  agentMemberId: string;
  branch: BranchChoice;
  files: File[];
  cardId: string | undefined;
  responder: SessionResponder | undefined;
}) {
  return {
    text: input.text.trim(),
    agentMemberId: input.agentMemberId,
    ownBranch: input.branch.kind !== "current",
    ...(input.branch.kind === "existing" && { branch: input.branch.name }),
    files: input.files,
    cardId: input.cardId,
    ...(input.responder?.kind === "model" && { responder: input.responder }),
  };
}

/**
 * A new session, straight in its chat (D-219): no dialog and no name to give.
 * It exists from its first message on, which also names it.
 */
export function NewSession({
  starter,
  workspaceId,
  project,
  cardId,
  onCreated,
}: {
  workspaceId: string;
  project: Project;
  cardId: string | undefined;
  starter?: import("./target.ts").Starter | undefined;
  onCreated: (session: ProjectSession) => void;
}) {
  const { t } = useTranslation("projects");
  const card = useCardIndex(workspaceId).data?.cards.find(
    (entry) => entry.id === cardId,
  );
  const { editors, agentMemberId, setChosen, loaded } = useEditors(
    workspaceId,
    project.id,
  );
  const { typed, setTyped, clear } = useSavedDraft(
    `${project.id}:${cardId ?? starter ?? ""}`,
  );
  const { branch, setBranch, files, setFiles, who, setWho, responder } =
    useChoices();
  const start = useStartSession(workspaceId, project.id);
  const prefix = starter ? `${t(`code.starters.${starter}.title`)} — ` : "";
  const text = typed ?? card?.title ?? prefix;
  const ready =
    project.state === "running" &&
    agentMemberId !== undefined &&
    responder !== undefined &&
    text.trim() !== "";
  const send = () => {
    if (!ready || start.isPending) return;
    start.mutate(
      buildStartBody({ text, agentMemberId, branch, files, cardId, responder }),
      {
        onSuccess: (created) => {
          clear();
          onCreated(created);
        },
      },
    );
  };
  return (
    <section className="flex h-full min-h-0 flex-col justify-end gap-3 overflow-auto bg-bg px-6 pb-5">
      <DraftHeading workspaceId={workspaceId} project={project} />
      <form
        className="mx-auto flex w-full max-w-[760px] flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        {loaded && editors.length === 0 ? (
          <p role="note" className="t3 text-sm">
            {t("code.noEditor")}
          </p>
        ) : null}
        {start.isError ? (
          <p role="alert" className="text-danger text-sm">
            {errorText(start.error)}
          </p>
        ) : null}
        <DraftBox
          workspaceId={workspaceId}
          project={project}
          text={text}
          onText={setTyped}
          onSend={send}
          canSend={ready && !start.isPending}
          editors={editors}
          agentMemberId={agentMemberId}
          onAgent={setChosen}
          who={who}
          onWho={setWho}
          branch={branch}
          onBranch={setBranch}
          files={files}
          onFiles={(added) => setFiles([...files, ...added])}
          onRemoveFile={(gone) =>
            setFiles(files.filter((file) => file !== gone))
          }
        />
      </form>
    </section>
  );
}
