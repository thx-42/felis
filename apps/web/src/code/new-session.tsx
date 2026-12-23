import type { Project, ProjectSession } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useCardIndex } from "../board/board-queries.ts";
import { errorText } from "../settings/errors.ts";
import { DraftBox } from "./draft-box.tsx";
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
  const { busy, failure, submit } = useStartWithPower(
    workspaceId,
    project,
    onCreated,
  );
  const prefix = starter ? `${t(`code.starters.${starter}.title`)} — ` : "";
  const text = typed ?? card?.title ?? prefix;
  const ready = readyToStart(agentMemberId, responder, text);
  const send = () => {
    if (!ready || agentMemberId === undefined) return;
    submit(
      buildStartBody({ text, agentMemberId, branch, files, cardId, responder }),
      clear,
    );
  };
  return (
    <section className="m-code-new">
      <div className="m-code-new-head">
        <h2>{t("code.draft.heading")}</h2>
        <p>
          {project.state === "running"
            ? t("code.draft.hint")
            : t("code.make.power", { name: project.name })}
        </p>
      </div>
      <form
        className="m-code-new-form"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        {loaded && editors.length === 0 ? (
          <p role="note" className="m-hint2">
            {t("code.noEditor")}
          </p>
        ) : null}
        {failure === null ? null : (
          <p role="alert" className="m-err">
            {errorText(failure)}
          </p>
        )}
        <DraftBox
          workspaceId={workspaceId}
          project={project}
          text={text}
          onText={setTyped}
          onSend={send}
          canSend={ready && !busy}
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
