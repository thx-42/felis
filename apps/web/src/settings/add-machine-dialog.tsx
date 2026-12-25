import type { SshProbeResult } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { VaultItemPicker } from "../safe/vault-item-picker.tsx";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { DeviceMachineDialog } from "./add-machine-device.tsx";
import { InstallMachineDialog } from "./add-machine-install.tsx";
import {
  BoatMachineDialog,
  type MachineKind,
  MachineKindTabs,
} from "./add-machine-kinds.tsx";
import {
  emptySshForm,
  type SshField,
  type SshForm,
  sshFormIssues,
} from "./add-machine-model.ts";
import { VmMachineDialog } from "./add-machine-vm.tsx";
import { useAddSshMachine, useProbeSshMachine } from "./machines-queries.ts";

function Labeled({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the child
    <label className={cn("field", className)}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function FormStep({
  form,
  onChange,
}: {
  form: SshForm;
  onChange: (field: SshField, value: string) => void;
}) {
  const { t } = useTranslation("settings");
  const workspaces = useMe().data?.workspaces ?? [];
  const text = (field: SshField, label: string, mono = false) => (
    <Labeled label={label}>
      <input
        value={form[field]}
        onChange={(event) => onChange(field, event.target.value)}
        autoComplete="off"
        spellCheck={false}
        className={cn(fieldClass, mono && "mono")}
      />
    </Labeled>
  );
  return (
    <div className="flex flex-col gap-[13px]">
      {text("name", t("machines.wizard.name"))}
      <div className="grid grid-cols-[1fr_96px] gap-[13px]">
        {text("host", t("machines.wizard.host"), true)}
        {text("port", t("machines.wizard.port"), true)}
      </div>
      {text("username", t("machines.wizard.username"), true)}
      <Labeled label={t("machines.wizard.workspace")}>
        <Select
          label={t("machines.wizard.workspace")}
          value={form.workspaceId}
          options={workspaces.map((workspace) => ({
            id: workspace.id,
            label: workspace.name,
          }))}
          onChange={(id) => onChange("workspaceId", id)}
        />
      </Labeled>
      <div className="field">
        <span className="label">{t("machines.wizard.keyRef")}</span>
        <VaultItemPicker
          workspaceId={form.workspaceId}
          use="ssh"
          value={form.keyRef}
          onChange={(value) => onChange("keyRef", value)}
          label={t("machines.wizard.keyRef")}
        />
        <span className="t3 text-xs">{t("machines.wizard.keyNote")}</span>
      </div>
    </div>
  );
}

function Step({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-[8px] text-sm">
      <i className={cn("dot", !ok && "warn")} />
      {children}
    </li>
  );
}

function ResultStep({ probe }: { probe: SshProbeResult }) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-[13px]">
      <ul className="flex flex-col gap-[8px]">
        <Step ok>{t("machines.wizard.stepSsh")}</Step>
        <Step ok>
          {t("machines.wizard.stepSystem", { os: probe.os, arch: probe.arch })}
        </Step>
        <Step ok={probe.docker !== null}>
          {probe.docker === null
            ? t("machines.wizard.stepNoDocker")
            : t("machines.wizard.stepDocker", { version: probe.docker })}
        </Step>
      </ul>
      <div className="flex flex-col gap-2">
        <span className="eyebrow">{t("machines.wizard.fingerprint")}</span>
        <code className="mono card card-pad break-all text-sm">
          {probe.fingerprint}
        </code>
        <p className="m-none">{t("machines.wizard.fingerprintCheck")}</p>
      </div>
    </div>
  );
}

/** Three steps: the server's details, the fingerprint the human confirms, then
 *  felis-node's installation. */
function SshMachineDialog({
  tabs,
  onClose,
}: {
  tabs: React.ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const [form, setForm] = useState<SshForm>(emptySshForm);
  const [probe, setProbe] = useState<SshProbeResult | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const probing = useProbeSshMachine();
  const adding = useAddSshMachine();
  const target = {
    workspaceId: form.workspaceId,
    host: form.host.trim(),
    port: Number(form.port),
    username: form.username,
    keyRef: form.keyRef.trim(),
  };
  const submit = () => {
    if (probe === null) {
      probing.mutate(target, { onSuccess: setProbe });
      return;
    }
    adding.mutate(
      { ...target, name: form.name.trim(), fingerprint: probe.fingerprint },
      { onSuccess: ({ machine }) => setAdded(machine.id) },
    );
  };
  const back = () => {
    adding.reset();
    setProbe(null);
  };
  if (added !== null) {
    return (
      <InstallMachineDialog
        machineId={added}
        title={t("machines.wizard.title")}
        onClose={onClose}
      />
    );
  }
  return (
    <FormDialog
      wide
      title={t("machines.wizard.title")}
      submitLabel={
        probe === null
          ? t("machines.wizard.connect")
          : t("machines.wizard.confirm")
      }
      canSubmit={
        probe === null
          ? sshFormIssues(form).length === 0
          : probe.docker !== null
      }
      state={probe === null ? probing : adding}
      extra={
        probe === null ? null : (
          <Button variant="ghost" onClick={back}>
            {t("machines.wizard.back")}
          </Button>
        )
      }
      onSubmit={submit}
      onClose={onClose}
    >
      {probe === null ? tabs : null}
      {probe === null ? (
        <FormStep
          form={form}
          onChange={(field, value) => {
            probing.reset();
            setForm({ ...form, [field]: value });
          }}
        />
      ) : (
        <ResultStep probe={probe} />
      )}
    </FormDialog>
  );
}

/** « Ajouter une machine »: an SSH server, boat.dev or another provider. */
export function AddMachineDialog({
  onClose,
  initialKind = "ssh",
}: {
  onClose: () => void;
  initialKind?: MachineKind | undefined;
}) {
  const [kind, setKind] = useState<MachineKind>(() => initialKind);
  const tabs = <MachineKindTabs value={kind} onChange={setKind} />;
  if (kind === "device") {
    return <DeviceMachineDialog tabs={tabs} onClose={onClose} />;
  }
  if (kind === "boat")
    return <BoatMachineDialog tabs={tabs} onClose={onClose} />;
  if (kind === "provider") {
    return <VmMachineDialog tabs={tabs} onClose={onClose} />;
  }
  return <SshMachineDialog tabs={tabs} onClose={onClose} />;
}
