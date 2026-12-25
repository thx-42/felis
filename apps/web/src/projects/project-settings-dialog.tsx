import type { Project } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { Choice, Section } from "./form-parts.tsx";
import { AgentsSection } from "./project-agents-section.tsx";
import {
  idleChoices,
  type SettingsDraft,
  settingsDraftOf,
  updateBody,
} from "./project-form.ts";
import { GitKeySection } from "./project-git-key.tsx";
import { VariablesSection } from "./project-variables.tsx";
import { useUpdateProject } from "./queries.ts";
import { ResourcesField } from "./resources-field.tsx";
import { GeneralTab, NetworkSection } from "./settings-fields.tsx";

function ResourcesSection({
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
    <Section title={t("settings.resources")}>
      <div className="m-box">
        <ResourcesField
          value={draft.resources}
          disabled={readOnly}
          onChange={(patch) =>
            set({ resources: { ...draft.resources, ...patch } })
          }
        />
        <div className="m-row m-code-choice-row">
          <span className="m-tx">{t("form.idle")}</span>
          <Choice
            values={idleChoices}
            value={draft.idleMinutes}
            disabled={readOnly}
            groupLabel={t("form.idle")}
            label={(minutes) => t(`form.idles.${minutes ?? "never"}`)}
            onChange={(idleMinutes) => set({ idleMinutes })}
          />
        </div>
      </div>
    </Section>
  );
}

/** The settings of a project: every section in one sheet, as the mockup's SP.pset. */
export function ProjectSettingsDialog({
  workspaceId,
  project,
  focusRunCommand = false,
  onClose,
}: {
  workspaceId: string;
  project: Project;
  /** Opened by « Lancer » without a command: the cursor goes to that field. */
  focusRunCommand?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("projects");
  const update = useUpdateProject(workspaceId, project.id);
  const [draft, setDraft] = useState(() => settingsDraftOf(project));
  const set = (patch: Partial<SettingsDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const readOnly = project.state === "archived";
  const body = readOnly ? undefined : updateBody(project, draft);
  const running = ["running", "starting", "stopping"].includes(project.state);
  return (
    <FormDialog
      title={project.name}
      submitLabel={t("settings.save")}
      canSubmit={body !== undefined}
      state={update}
      onClose={onClose}
      onSubmit={() => {
        if (body) update.mutate(body, { onSuccess: onClose });
      }}
    >
      <div className="m-code-form">
        <GeneralTab
          workspaceId={workspaceId}
          project={project}
          draft={draft}
          readOnly={readOnly}
          focusRunCommand={focusRunCommand}
          set={set}
        />
        <ResourcesSection draft={draft} readOnly={readOnly} set={set} />
        <NetworkSection
          draft={draft}
          readOnly={readOnly}
          running={running}
          set={set}
        />
        <VariablesSection
          workspaceId={workspaceId}
          variables={draft.variables}
          readOnly={readOnly}
          onChange={(variables) => set({ variables })}
        />
        <GitKeySection
          workspaceId={workspaceId}
          credential={draft.credential}
          readOnly={readOnly}
          onChange={(credential) => set({ credential })}
        />
        <AgentsSection
          workspaceId={workspaceId}
          projectId={project.id}
          readOnly={readOnly}
        />
      </div>
    </FormDialog>
  );
}
