import type { Project, ProjectSession } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useCardIndex } from "../board/board-queries.ts";
import { errorText } from "../settings/errors.ts";
import { DraftBox } from "./draft-box.tsx";
import { useRaceSubmit, useStartRace } from "./race-start.ts";
import {
  buildStartBody,
  readyToStart,
  useChoices,
  useEditors,
  useSavedDraft,
  useStartWithPower,
} from "./start-session.ts";
import type { Starter } from "./target.ts";

export { draftTitle } from "./start-session.ts";

function NewHead({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  return (
    <div className="m-code-new-head">
      <h2>{t("code.draft.heading")}</h2>
      <p>
        {project.state === "running"
          ? t("code.draft.hint")
          : t("code.make.power", { name: project.name })}
      </p>
    </div>
  );
}

function useNewSessionForm(input: {
  starter?: Starter | undefined;
  workspaceId: string;
  project: Project;
  cardId: string | undefined;
  onCreated: (session: ProjectSession) => void;
}) {
  const { starter, workspaceId, project, cardId, onCreated } = input;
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
  const { branch, setBranch, files, setFiles, who, setWho, ...choice } =
    useChoices(workspaceId);
  const { busy, failure, submit } = useStartWithPower(
    workspaceId,
    project,
    onCreated,
  );
  const race = useStartRace(workspaceId, project, onCreated);
  const prefix = starter ? `${t(`code.starters.${starter}.title`)} — ` : "";
  const text = typed ?? card?.title ?? prefix;
  const onRace = useRaceSubmit(race, {
    text,
    files,
    agentMemberId,
    clear,
    cardId,
  });
  const ready = readyToStart(agentMemberId, choice.responder, text);
  const send = () => {
    if (!ready || agentMemberId === undefined) return;
    submit(
      buildStartBody({
        text,
        agentMemberId,
        branch,
        ownBranch: choice.ownBranch,
        files,
        cardId,
        responder: choice.responderToSend,
      }),
      clear,
    );
  };
  return {
    editors,
    agentMemberId,
    setChosen,
    loaded,
    text,
    setTyped,
    branch,
    setBranch,
    files,
    setFiles,
    who,
    setWho,
    busy,
    failure,
    send,
    ready,
    onRace,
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
  starter?: Starter | undefined;
  onCreated: (session: ProjectSession) => void;
}) {
  const { t } = useTranslation("projects");
  const form = useNewSessionForm({
    starter,
    workspaceId,
    project,
    cardId,
    onCreated,
  });
  return (
    <section className="m-code-new">
      <NewHead project={project} />
      <form
        className="m-code-new-form"
        onSubmit={(event) => {
          event.preventDefault();
          form.send();
        }}
      >
        {form.loaded && form.editors.length === 0 ? (
          <p role="note" className="m-hint2">
            {t("code.noEditor")}
          </p>
        ) : null}
        {form.failure === null ? null : (
          <p role="alert" className="m-err">
            {errorText(form.failure)}
          </p>
        )}
        <DraftBox
          workspaceId={workspaceId}
          project={project}
          text={form.text}
          onText={form.setTyped}
          onSend={form.send}
          canSend={form.ready && !form.busy}
          editors={form.editors}
          agentMemberId={form.agentMemberId}
          onAgent={form.setChosen}
          who={form.who}
          onWho={form.setWho}
          branch={form.branch}
          onBranch={form.setBranch}
          files={form.files}
          onFiles={(added) => form.setFiles([...form.files, ...added])}
          onRemoveFile={(gone) =>
            form.setFiles(form.files.filter((file) => file !== gone))
          }
          onRace={form.onRace}
        />
      </form>
    </section>
  );
}
