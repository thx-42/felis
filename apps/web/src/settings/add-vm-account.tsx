import {
  type VmAccount,
  type VmProviderKind,
  vmProviderKindSchema,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { VaultItemPicker } from "../safe/vault-item-picker.tsx";
import { type VmAccountForm, vmAccountBody } from "./vm-model.ts";
import { useAddVmAccount, useUpdateVmAccount } from "./vm-queries.ts";
import { type SizeChoice, VmSizeFields } from "./vm-size-fields.tsx";

function AccountFields({
  workspaceId,
  form,
  onChange,
}: {
  workspaceId: string;
  form: VmAccountForm;
  onChange: (patch: Partial<VmAccountForm>) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-[13px]">
      <div className="seg self-start">
        {vmProviderKindSchema.options.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={kind === form.kind}
            className={cn(kind === form.kind && "on")}
            onClick={() => onChange({ kind })}
          >
            {t(`vm.kinds.${kind}`)}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="label">{t("vm.name")}</span>
        <input
          value={form.name}
          maxLength={100}
          autoComplete="off"
          onChange={(event) => onChange({ name: event.target.value })}
          className={fieldClass}
        />
      </label>
      <div className="field">
        <span className="label">{t("vm.apiKey")}</span>
        <VaultItemPicker
          workspaceId={workspaceId}
          use="any"
          value={form.apiKeyRef}
          onChange={(apiKeyRef) => onChange({ apiKeyRef })}
          label={t("vm.apiKey")}
        />
      </div>
    </div>
  );
}

/** The default region and size, chosen among the sizes the new account offers. */
function DefaultsStep({
  workspaceId,
  account,
  onClose,
}: {
  workspaceId: string;
  account: VmAccount;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const update = useUpdateVmAccount(workspaceId);
  const [choice, setChoice] = useState<SizeChoice>({ region: "", size: "" });
  return (
    <FormDialog
      wide
      title={t("vm.defaultsTitle", { name: account.name })}
      cancelLabel={t("vm.later")}
      submitLabel={t("vm.save")}
      canSubmit={choice.size !== ""}
      state={update}
      onSubmit={() =>
        update.mutate(
          {
            id: account.id,
            region: choice.region === "" ? null : choice.region,
            size: choice.size,
          },
          { onSuccess: onClose },
        )
      }
      onClose={onClose}
    >
      <VmSizeFields
        workspaceId={workspaceId}
        account={account}
        value={choice}
        onChange={setChoice}
      />
    </FormDialog>
  );
}

/** Adds an account at a VM provider, then asks for its default region and size. */
export function AddVmAccountDialog({
  workspaceId,
  initialKind = "hetzner",
  onClose,
}: {
  workspaceId: string;
  initialKind?: VmProviderKind | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const add = useAddVmAccount(workspaceId);
  const [form, setForm] = useState<VmAccountForm>({
    kind: initialKind,
    name: "",
    apiKeyRef: "",
  });
  const body = vmAccountBody(form);
  if (add.isSuccess) {
    return (
      <DefaultsStep
        workspaceId={workspaceId}
        account={add.data}
        onClose={onClose}
      />
    );
  }
  return (
    <FormDialog
      wide
      title={t("vm.addTitle")}
      submitLabel={t("vm.addSubmit")}
      canSubmit={body !== undefined}
      state={add}
      onSubmit={() => {
        if (body) add.mutate(body);
      }}
      onClose={onClose}
    >
      <AccountFields
        workspaceId={workspaceId}
        form={form}
        onChange={(patch) => {
          add.reset();
          setForm({ ...form, ...patch });
        }}
      />
    </FormDialog>
  );
}
