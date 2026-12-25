import { projectStarterSchema } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { VaultItemPicker } from "../safe/vault-item-picker.tsx";
import { useVmAccounts } from "../settings/vm-queries.ts";
import { MenuSelect } from "../ui/menu-select.tsx";
import { Choice, Section } from "./form-parts.tsx";
import { useMachineNames } from "./machine-name.ts";
import {
  boatAccountOf,
  idleChoices,
  localMachineId,
  type MachineChoice,
  machineChoices,
  type ProjectDraft,
  projectBody,
} from "./project-form.ts";
import { useCreateProject, useMachines } from "./queries.ts";
import { resourcesDraftOf } from "./resources.ts";
import { ResourcesField } from "./resources-field.tsx";

const starters = ["none", ...projectStarterSchema.options] as const;

/** The option picked in the language list; anything unknown is « none ». */
function starterOf(value: string): ProjectDraft["starter"] {
  const parsed = projectStarterSchema.safeParse(value);
  return parsed.success ? parsed.data : "none";
}

function machineChoicesOf(
  choices: MachineChoice[],
  names: ReturnType<typeof useMachineNames>,
  value: string,
  onChange: (id: string) => void,
) {
  return (
    <fieldset className="m-sgm m-code-machines">
      {choices.map((machine) => (
        <button
          key={machine.id}
          type="button"
          aria-pressed={machine.id === value}
          disabled={!machine.online}
          title={names.kind(machine)}
          className={cn(machine.id === value && "m-on")}
          onClick={() => onChange(machine.id)}
        >
          {names.name(machine)}
        </button>
      ))}
    </fieldset>
  );
}

function SourceRows({
  workspaceId,
  draft,
  set,
}: {
  workspaceId: string;
  draft: ProjectDraft;
  set: (patch: Partial<ProjectDraft>) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="m-box">
      <div className="m-row m-code-choice-row">
        <span className="m-tx">{t("form.source")}</span>
        <Choice
          values={["empty", "clone"] as const}
          value={draft.source}
          groupLabel={t("form.source")}
          label={(kind) => t(`form.sources.${kind}`)}
          onChange={(source) => set({ source })}
        />
      </div>
      <label className="m-row m-fdr">
        <span className="m-tx">{t("form.name")}</span>
        <input
          aria-label={t("form.name")}
          placeholder={t("form.namePlaceholder")}
          value={draft.name}
          maxLength={60}
          autoComplete="off"
          onChange={(event) => set({ name: event.target.value })}
        />
      </label>
      {draft.source === "empty" ? (
        <div className="m-row m-code-choice-row">
          <span className="m-tx">{t("form.starter.label")}</span>
          <MenuSelect
            inline
            side="bottom"
            label={t("form.starter.label")}
            className="m-code-pick m-code-pjpick"
            value={draft.starter}
            onChange={(starter) => set({ starter: starterOf(starter) })}
            options={starters.map((starter) => ({
              id: starter,
              label: t(`form.starter.${starter}`),
            }))}
          />
        </div>
      ) : (
        <>
          <label className="m-row m-fdr">
            <span className="m-tx">{t("form.url")}</span>
            <input
              aria-label={t("form.url")}
              placeholder={t("form.url")}
              value={draft.url}
              spellCheck={false}
              onChange={(event) => set({ url: event.target.value })}
              className="m-mono"
            />
          </label>
          <div className="m-row m-code-colrow">
            <span className="m-tx">{t("form.credential")}</span>
            <VaultItemPicker
              workspaceId={workspaceId}
              use="git"
              value={draft.credential}
              onChange={(credential) => set({ credential })}
              label={t("form.credential")}
              className="m-code-vault"
            />
          </div>
        </>
      )}
    </div>
  );
}

function WhereRows({
  workspaceId,
  draft,
  set,
  choices,
  machineId,
}: {
  workspaceId: string;
  draft: ProjectDraft;
  set: (patch: Partial<ProjectDraft>) => void;
  choices: MachineChoice[];
  machineId: string;
}) {
  const { t } = useTranslation("projects");
  const names = useMachineNames();
  return (
    <div className="m-box">
      <div className="m-row m-code-choice-row">
        <span className="m-tx">{t("form.machine")}</span>
        {machineChoicesOf(choices, names, machineId, (id) =>
          set({ machineId: id }),
        )}
      </div>
      {boatAccountOf(machineId) === null ? null : (
        <div className="m-row m-code-colrow">
          <p>{t("form.vmKey")}</p>
          <VaultItemPicker
            workspaceId={workspaceId}
            use="ssh"
            value={draft.vmKeyRef}
            onChange={(vmKeyRef) => set({ vmKeyRef })}
            label={t("form.vmKey")}
            className="m-code-vault"
          />
          <p className="m-hint2 m-code-hint">{t("form.boatDisk")}</p>
        </div>
      )}
      <ResourcesField
        value={draft.resources}
        onChange={(patch) =>
          set({ resources: { ...draft.resources, ...patch } })
        }
      />
      <div className="m-row m-code-choice-row">
        <span className="m-tx">{t("form.idle")}</span>
        <Choice
          values={idleChoices}
          value={draft.idleMinutes}
          groupLabel={t("form.idle")}
          label={(minutes) => t(`form.idles.${minutes ?? "never"}`)}
          onChange={(idleMinutes) => set({ idleMinutes })}
        />
      </div>
    </div>
  );
}

const emptyDraft: ProjectDraft = {
  name: "",
  source: "empty",
  starter: "none",
  url: "",
  credential: "",
  machineId: localMachineId,
  vmKeyRef: "",
  resources: resourcesDraftOf("medium"),
  idleMinutes: 60,
};

export function NewProjectDialog({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("projects");
  const create = useCreateProject(workspaceId);
  const [draft, setDraft] = useState<ProjectDraft>(emptyDraft);
  const set = (patch: Partial<ProjectDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const choices = machineChoices(
    useMachines().data ?? [],
    useVmAccounts(workspaceId).data ?? [],
  );
  const machineId = choices.some((choice) => choice.id === draft.machineId)
    ? draft.machineId
    : (choices[0]?.id ?? localMachineId);
  const body = projectBody({ ...draft, machineId });
  return (
    <FormDialog
      single
      title={t("form.title")}
      submitLabel={t("form.create")}
      canSubmit={body !== undefined}
      state={create}
      onClose={onClose}
      onSubmit={() => {
        if (body) create.mutate(body, { onSuccess: onClose });
      }}
    >
      <Section title={t("form.origin")}>
        <SourceRows workspaceId={workspaceId} draft={draft} set={set} />
        <p className="m-hint2 m-code-hint">{t("form.nameHint")}</p>
      </Section>
      <Section title={t("form.where")}>
        <WhereRows
          workspaceId={workspaceId}
          draft={draft}
          set={set}
          choices={choices}
          machineId={machineId}
        />
      </Section>
    </FormDialog>
  );
}
