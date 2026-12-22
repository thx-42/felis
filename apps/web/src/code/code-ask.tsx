import type { Project, ProjectSession } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import {
  useProjectAgentRights,
  useProjectLead,
  useSetProjectAgentRight,
} from "../projects/agent-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { MenuSelect } from "../ui/menu-select.tsx";
import { type BranchChoice, BranchSelect } from "./branch-select.tsx";
import { DraftBox } from "./draft-box.tsx";
import { PlusMenu } from "./plus-menu.tsx";
import {
  agentDraft,
  type ResponderDraft,
  ResponderPicker,
  responderOf,
} from "./responder-picker.tsx";
import { useStartSession } from "./start-session.ts";
import { WakingLine } from "./waking-line.tsx";

/** The agents that may edit the project, and the one that takes the request. */
function useEditors(workspaceId: string, projectId: string) {
  const members = stillHere(useSidebar(workspaceId).data?.members ?? []);
  const rights = useProjectAgentRights(workspaceId, projectId).data;
  const lead = useProjectLead(workspaceId, projectId).data?.lead;
  const editors = members.filter(
    (member) =>
      member.kind === "agent" &&
      rights?.agents.some(
        (entry) => entry.agentId === member.agentId && entry.right === "edit",
      ),
  );
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const leadId = lead?.kind === "agent" ? lead.memberId : undefined;
  const editor =
    editors.find((member) => member.id === chosen) ??
    editors.find((member) => member.id === leadId) ??
    editors[0];
  // Those one could let in, when nobody may edit yet.
  const others = members.flatMap(({ agentId, displayName }) =>
    agentId !== undefined &&
    rights?.agents.some((entry) => entry.agentId === agentId)
      ? [{ agentId, displayName }]
      : [],
  );
  return { editors, editor, others, setChosen, loaded: rights !== undefined };
}

/** Nobody may edit the project: letting an agent in takes one click, here. */
function LetIn({
  workspaceId,
  project,
  agents,
}: {
  workspaceId: string;
  project: Project;
  agents: readonly { agentId: string; displayName: string }[];
}) {
  const { t } = useTranslation("projects");
  const set = useSetProjectAgentRight(workspaceId, project.id);
  return (
    <div
      role="note"
      className="card flex flex-wrap items-center gap-2 px-4 py-3 text-sm"
    >
      <p className="t2 min-w-48 flex-1">
        {agents.length === 0
          ? t("settings.noAgents")
          : t("code.home.letIn", { project: project.name })}
      </p>
      {agents.map((agent) => (
        <Button
          key={agent.agentId}
          variant="secondary"
          size="sm"
          disabled={set.isPending}
          onClick={() => set.mutate({ agentId: agent.agentId, right: "edit" })}
        >
          {t("code.home.letInAgent", { name: agent.displayName })}
        </Button>
      ))}
      {set.isError ? (
        <p role="alert" className="basis-full text-danger text-xs">
          {errorText(set.error)}
        </p>
      ) : null}
    </div>
  );
}

type Editors = ReturnType<typeof useEditors>;

/** Under the field: attach, who works and who answers. */
function AskTools({
  workspaceId,
  project,
  text,
  onText,
  files,
  onFiles,
  editors,
  editor,
  setChosen,
  who,
  setWho,
}: Pick<Editors, "editors" | "editor" | "setChosen"> & {
  workspaceId: string;
  project: Project;
  text: string;
  onText: (text: string) => void;
  files: readonly File[];
  onFiles: (files: readonly File[]) => void;
  who: ResponderDraft;
  setWho: (next: ResponderDraft) => void;
}) {
  const { t } = useTranslation("projects");
  const spaced = text === "" || text.endsWith(" ") ? text : `${text} `;
  return (
    <>
      <PlusMenu
        workspaceId={workspaceId}
        project={project}
        onFiles={(added) => onFiles([...files, ...added])}
        onRecent={(path) => onText(`${spaced}\`${path}\` `)}
      />
      {editors.length > 1 ? (
        <MenuSelect
          label={t("code.agentLabel")}
          value={editor?.id ?? ""}
          onChange={setChosen}
          options={editors.map((member) => ({
            id: member.id,
            label: member.displayName,
          }))}
        />
      ) : null}
      <ResponderPicker
        workspaceId={workspaceId}
        agentName={editor?.displayName ?? ""}
        value={who}
        onChange={setWho}
      />
    </>
  );
}

/** A request to an agent of the project: it becomes a conversation (D-219). */
export function CodeAsk({
  workspaceId,
  project,
  cardId,
  text,
  onText,
  onSent,
  files,
  onFiles,
  picker,
  onCreated,
}: {
  workspaceId: string;
  project: Project;
  cardId: string | undefined;
  text: string;
  onText: (text: string) => void;
  /** The message has left, wherever the person is by then. */
  onSent: () => void;
  files: readonly File[];
  onFiles: (files: readonly File[]) => void;
  picker: ReactNode;
  onCreated: (session: ProjectSession) => void;
}) {
  const { t } = useTranslation("projects");
  const { editors, editor, others, setChosen, loaded } = useEditors(
    workspaceId,
    project.id,
  );
  const [branch, setBranch] = useState<BranchChoice>({ kind: "new" });
  const [who, setWho] = useState(agentDraft);
  const responder = responderOf(who);
  const { start, waking } = useStartSession(workspaceId, project, onSent);
  const send = () => {
    if (editor === undefined || responder === undefined) return;
    if (text.trim() === "" || start.isPending) return;
    start.mutate(
      {
        text: text.trim(),
        agentMemberId: editor.id,
        branch,
        responder,
        files,
        cardId,
      },
      { onSuccess: onCreated },
    );
  };
  return (
    <>
      {loaded && editors.length === 0 ? (
        <LetIn workspaceId={workspaceId} project={project} agents={others} />
      ) : null}
      <DraftBox
        text={text}
        onText={onText}
        onSend={send}
        canSend={
          editor !== undefined &&
          responder !== undefined &&
          text.trim() !== "" &&
          !start.isPending
        }
        sendLabel={t("code.draft.send")}
        examples={[
          t("code.draft.example1"),
          t("code.draft.example2"),
          t("code.draft.example3"),
          t("code.draft.example4"),
        ]}
        files={files}
        onRemoveFile={(gone) => onFiles(files.filter((file) => file !== gone))}
      >
        <AskTools
          {...{ workspaceId, project, text, onText, files, onFiles }}
          {...{ editors, editor, setChosen, who, setWho }}
        />
      </DraftBox>
      <div className="flex flex-wrap items-center gap-1">
        {picker}
        <BranchSelect
          workspaceId={workspaceId}
          project={project}
          value={branch}
          onChange={setBranch}
        />
      </div>
      {waking ? <WakingLine project={project} /> : null}
      {start.isError ? (
        <p role="alert" className="text-danger text-sm">
          {errorText(start.error)}
        </p>
      ) : null}
    </>
  );
}
