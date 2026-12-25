import type { VmMachineCreated } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
import { useMe } from "../onboarding/queries.ts";
import { VaultItemPicker } from "../safe/vault-item-picker.tsx";
import { Select } from "../ui/select.tsx";
import {
  InstallFailure,
  InstallMachineDialog,
  StepList,
} from "./add-machine-install.tsx";
import {
  emptyVmMachineForm,
  serverAccounts,
  type VmMachineForm,
  vmFailure,
  vmMachineBody,
  vmStepStates,
  withAccount,
} from "./vm-model.ts";
import { useCreateVmMachine, useVmAccounts } from "./vm-queries.ts";
import { VmSizeFields } from "./vm-size-fields.tsx";

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the child
    <label className="field">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function VmFields({
  form,
  onChange,
}: {
  form: VmMachineForm;
  onChange: (form: VmMachineForm) => void;
}) {
  const { t } = useTranslation("settings");
  const workspaces = useMe().data?.workspaces ?? [];
  const accounts = useVmAccounts(form.workspaceId);
  const offered = serverAccounts(accounts.data ?? []);
  const account = offered.find((entry) => entry.id === form.accountId);
  return (
    <div className="flex flex-col gap-[13px]">
      <div className="grid grid-cols-2 gap-[13px]">
        <Labeled label={t("machines.wizard.workspace")}>
          <Select
            label={t("machines.wizard.workspace")}
            value={form.workspaceId}
            options={workspaces.map((workspace) => ({
              id: workspace.id,
              label: workspace.name,
            }))}
            onChange={(workspaceId) =>
              onChange({
                ...withAccount(form, undefined),
                workspaceId,
                keyRef: "",
              })
            }
          />
        </Labeled>
        <Labeled label={t("vm.account")}>
          <Select
            label={t("vm.account")}
            value={form.accountId}
            options={offered.map((entry) => ({
              id: entry.id,
              label: t("vm.accountOption", {
                name: entry.name,
                kind: t(`vm.kinds.${entry.kind}`),
              }),
            }))}
            onChange={(id) =>
              onChange(
                withAccount(
                  form,
                  offered.find((entry) => entry.id === id),
                ),
              )
            }
            disabled={offered.length === 0}
          />
        </Labeled>
      </div>
      {accounts.isSuccess && offered.length === 0 ? (
        <p className="m-none">{t("vm.noServerAccount")}</p>
      ) : null}
      <Labeled label={t("machines.wizard.name")}>
        <input
          value={form.name}
          maxLength={100}
          autoComplete="off"
          onChange={(event) => onChange({ ...form, name: event.target.value })}
          className={fieldClass}
        />
      </Labeled>
      {account === undefined ? null : (
        <VmSizeFields
          workspaceId={form.workspaceId}
          account={account}
          value={{ region: form.region, size: form.size }}
          onChange={(choice) => onChange({ ...form, ...choice })}
        />
      )}
      <div className="field">
        <span className="label">{t("vm.sshKey")}</span>
        <VaultItemPicker
          workspaceId={form.workspaceId}
          use="ssh"
          value={form.keyRef}
          onChange={(keyRef) => onChange({ ...form, keyRef })}
          label={t("vm.sshKey")}
        />
      </div>
    </div>
  );
}

function CreatedReport({ created }: { created: VmMachineCreated }) {
  const { t } = useTranslation("settings");
  const failure = vmFailure(created.steps);
  return (
    <>
      <StepList running={null} rows={vmStepStates(created.steps)} />
      {failure === null ? (
        <p className="text-sm">{t("machines.install.done")}</p>
      ) : (
        <InstallFailure
          message={t(
            failure.retryInstall ? "machines.install.failedAt" : "vm.failedAt",
            { step: t(`machines.install.steps.${failure.step.key}`) },
          )}
          detail={failure.step.detail ?? ""}
        />
      )}
    </>
  );
}

/** « Autre fournisseur »: rents a server at Hetzner or DigitalOcean, then
 *  shows its creation, boot and installation. */
export function VmMachineDialog({
  tabs,
  onClose,
}: {
  tabs: ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const create = useCreateVmMachine();
  const [form, setForm] = useState<VmMachineForm>(emptyVmMachineForm);
  const [reinstall, setReinstall] = useState<string | null>(null);
  const body = vmMachineBody(form);
  const failure = create.isSuccess ? vmFailure(create.data.steps) : null;
  if (reinstall !== null) {
    return (
      <InstallMachineDialog
        machineId={reinstall}
        title={t("machines.wizard.title")}
        onClose={onClose}
      />
    );
  }
  const started = create.isPending || create.isSuccess;
  return (
    <FormDialog
      wide
      title={t("machines.wizard.title")}
      {...(started ? { cancelLabel: t("machines.install.close") } : {})}
      submitLabel={
        !create.isSuccess
          ? t("vm.create")
          : failure?.retryInstall
            ? t("machines.install.retry")
            : t("machines.install.finish")
      }
      canSubmit={create.isSuccess || body !== undefined}
      state={{ isPending: create.isPending, error: create.error }}
      onSubmit={() => {
        if (!create.isSuccess) {
          if (body) create.mutate(body);
        } else if (failure?.retryInstall) {
          setReinstall(create.data.machine.id);
        } else onClose();
      }}
      onClose={onClose}
    >
      {started ? null : tabs}
      {create.isPending ? (
        <StepList running={t("vm.creating")} rows={vmStepStates(null)} />
      ) : create.isSuccess ? (
        <CreatedReport created={create.data} />
      ) : (
        <VmFields
          form={form}
          onChange={(next) => {
            create.reset();
            setForm(next);
          }}
        />
      )}
    </FormDialog>
  );
}
