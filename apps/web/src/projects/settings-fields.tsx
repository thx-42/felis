import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Switch } from "../kit/controls.tsx";
import { Section } from "./form-parts.tsx";
import { useRunCommand } from "./ide/run-queries.ts";
import type { SettingsDraft } from "./project-form.ts";

/** What every section of the settings receives: the whole draft, kept across fields. */
export type TabProps = {
  workspaceId: string;
  project: Project;
  draft: SettingsDraft;
  readOnly: boolean;
  focusRunCommand: boolean;
  set: (patch: Partial<SettingsDraft>) => void;
};

const blockedRanges = "192.168.0.0/16 · 10.0.0.0/8";

/** The bridge is chosen when the environment starts: switched only while it is off (D-156). */
export function NetworkSection({
  draft,
  readOnly,
  running,
  set,
}: {
  draft: SettingsDraft;
  readOnly: boolean;
  running: boolean;
  set: (patch: Partial<SettingsDraft>) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <Section title={t("settings.network")}>
      <div className="m-box">
        <div className="m-row">
          <span className="m-tx">
            {t("settings.localNetwork")}
            {running ? (
              <p>{t("settings.stopFirst")}</p>
            ) : draft.localNetwork ? null : (
              <p className="m-mono">
                {t("settings.blocked", { ranges: blockedRanges })}
              </p>
            )}
          </span>
          <Switch
            label={t("settings.localNetwork")}
            checked={draft.localNetwork}
            disabled={readOnly || running}
            onChange={(next) => set({ localNetwork: next })}
          />
        </div>
      </div>
    </Section>
  );
}

/** The command « Lancer » runs; the detected one shows while the field is empty. */
function RunCommandField({
  workspaceId,
  project,
  draft,
  readOnly,
  focus,
  set,
}: {
  workspaceId: string;
  project: Project;
  draft: SettingsDraft;
  readOnly: boolean;
  focus: boolean;
  set: (patch: Partial<SettingsDraft>) => void;
}) {
  const { t } = useTranslation("projects");
  const run = useRunCommand(
    workspaceId,
    project.id,
    project.state === "running",
  );
  const detected = run.data?.detected ? run.data.command : null;
  return (
    <label className="m-row m-fdr">
      <span className="m-tx">{t("settings.runCommand")}</span>
      <input
        aria-label={t("settings.runCommand")}
        placeholder={detected ?? t("settings.runCommandExample")}
        value={draft.runCommand}
        maxLength={500}
        autoComplete="off"
        spellCheck={false}
        // biome-ignore lint/a11y/noAutofocus: « Lancer » without a command opens the settings on this field.
        autoFocus={focus}
        disabled={readOnly}
        onChange={(event) => set({ runCommand: event.target.value })}
        className="m-mono"
      />
    </label>
  );
}

/** The command « Problèmes » runs; package.json's scripts stand in while it is empty. */
function CheckCommandField({
  draft,
  readOnly,
  set,
}: {
  draft: SettingsDraft;
  readOnly: boolean;
  set: (patch: Partial<SettingsDraft>) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <label className="m-row m-fdr">
      <span className="m-tx">{t("settings.checkCommand")}</span>
      <input
        aria-label={t("settings.checkCommand")}
        placeholder={t("settings.checkCommandDetected")}
        value={draft.checkCommand}
        maxLength={500}
        autoComplete="off"
        spellCheck={false}
        disabled={readOnly}
        onChange={(event) => set({ checkCommand: event.target.value })}
        className="m-mono"
      />
    </label>
  );
}

function NameField({
  draft,
  readOnly,
  set,
}: {
  draft: SettingsDraft;
  readOnly: boolean;
  set: (patch: Partial<SettingsDraft>) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <label className="m-row m-fdr">
      <span className="m-tx">{t("form.name")}</span>
      <input
        aria-label={t("form.name")}
        value={draft.name}
        maxLength={60}
        autoComplete="off"
        disabled={readOnly}
        onChange={(event) => set({ name: event.target.value })}
      />
    </label>
  );
}

/** Name and commands: what the project is called and how it runs. */
export function GeneralTab({
  workspaceId,
  project,
  draft,
  readOnly,
  focusRunCommand,
  set,
}: TabProps) {
  const { t } = useTranslation("projects");
  return (
    <Section title={t("settings.general")}>
      <div className="m-box">
        <NameField draft={draft} readOnly={readOnly} set={set} />
        <RunCommandField
          workspaceId={workspaceId}
          project={project}
          draft={draft}
          readOnly={readOnly}
          focus={focusRunCommand}
          set={set}
        />
        <CheckCommandField draft={draft} readOnly={readOnly} set={set} />
      </div>
    </Section>
  );
}
