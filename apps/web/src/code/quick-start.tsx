import type { Project, ProjectSession } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CreateArtifact } from "../artifacts/create-artifact.tsx";
import { Dither } from "../kit/bits.tsx";
import { Chips } from "../kit/controls.tsx";
import { skin } from "../kit/hue.ts";
import { errorText } from "../settings/errors.ts";
import { MenuSelect } from "../ui/menu-select.tsx";
import { DraftBox, type DraftBoxProps } from "./draft-box.tsx";
import { useRaceSubmit, useStartRace } from "./race-start.ts";
import {
  buildStartBody,
  readyToStart,
  useChoices,
  useEditors,
  useSavedDraft,
  useStartWithPower,
} from "./start-session.ts";

function QuickHint({
  project,
  projects,
  onProject,
}: {
  project: Project;
  projects: readonly Project[];
  onProject: (id: string) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <p className="m-code-start-hint">
      <MenuSelect
        label={t("code.card.project")}
        className="m-code-pick m-code-pjpick"
        value={project.id}
        options={projects.map((entry) => ({
          id: entry.id,
          label: entry.name,
        }))}
        onChange={onProject}
      />
      <span>{t("code.make.hint", { name: project.name })}</span>
    </p>
  );
}

function QuickForm({
  onSend,
  failure,
  busy,
  ready,
  ...box
}: DraftBoxProps & {
  onSend: () => void;
  failure: Error | null;
  busy: boolean;
  ready: boolean;
}) {
  return (
    <form
      className="m-code-start-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      {failure === null ? null : (
        <p role="alert" className="m-err">
          {errorText(failure)}
        </p>
      )}
      <DraftBox {...box} onSend={onSend} canSend={ready && !busy} />
    </form>
  );
}

const modes = ["code", "design", "app"] as const;

/** Code right here, or start from a drawing or a small app, with the same words. */
function MakeModes({
  workspaceId,
  text,
}: {
  workspaceId: string;
  text: string;
}) {
  const { t } = useTranslation("projects");
  const [mode, setMode] = useState<(typeof modes)[number]>("code");
  return (
    <>
      <Chips
        label={t("code.make.modes.label")}
        value={mode}
        options={modes.map((id) => ({ id, label: t(`code.make.modes.${id}`) }))}
        onChange={setMode}
      />
      {mode === "code" ? null : (
        <CreateArtifact
          workspaceId={workspaceId}
          initialKind={mode}
          initialText={text}
          onClose={() => setMode("code")}
        />
      )}
    </>
  );
}

/** The composer of the code page: sends the first message and opens its session. */
export function QuickStart({
  workspaceId,
  project,
  projects,
  onProject,
  onCreated,
}: {
  workspaceId: string;
  project: Project;
  projects: readonly Project[];
  onProject: (id: string) => void;
  onCreated: (session: ProjectSession) => void;
}) {
  const { t } = useTranslation("projects");
  const { editors, agentMemberId, setChosen, loaded } = useEditors(
    workspaceId,
    project.id,
  );
  const { typed, setTyped, clear } = useSavedDraft(`${project.id}:quick`);
  const { branch, setBranch, files, setFiles, who, setWho, ...choice } =
    useChoices(workspaceId);
  const { busy, failure, submit } = useStartWithPower(
    workspaceId,
    project,
    onCreated,
  );
  const race = useStartRace(workspaceId, project, onCreated);
  const text = typed ?? "";
  const onRace = useRaceSubmit(race, { text, files, agentMemberId, clear });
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
        cardId: undefined,
        responder: choice.responderToSend,
      }),
      clear,
    );
  };
  return (
    <section
      className="m-pan m-ovv m-code-start"
      style={skin({ h: 200 })}
      aria-label={t("code.make.title")}
    >
      <Dither />
      <h3>{t("code.make.title")}</h3>
      <MakeModes workspaceId={workspaceId} text={text} />
      {loaded && editors.length === 0 ? (
        <p role="note" className="m-hint2 m-code-start-down">
          {t("code.noEditor")}
        </p>
      ) : null}
      <QuickForm
        workspaceId={workspaceId}
        project={project}
        text={text}
        onText={setTyped}
        onSend={send}
        canSend={false}
        editors={editors}
        agentMemberId={agentMemberId}
        onAgent={setChosen}
        who={who}
        onWho={setWho}
        branch={branch}
        onBranch={setBranch}
        files={files}
        onFiles={(added) => setFiles([...files, ...added])}
        onRemoveFile={(gone) => setFiles(files.filter((file) => file !== gone))}
        failure={failure}
        busy={busy}
        ready={ready}
        onRace={onRace}
      />
      <QuickHint project={project} projects={projects} onProject={onProject} />
    </section>
  );
}
