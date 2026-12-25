import type { PersonCode, Role } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { copyText } from "../lib/clipboard.ts";
import { networkName } from "../settings/gateway/helpers.ts";
import { GatewayDialog } from "../settings/gateway/modal.tsx";
import { NetworkBadge } from "../settings/gateway/network-badge.tsx";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Select } from "../ui/select.tsx";
import { RoleDot } from "./parts.tsx";
import { useAddPerson } from "./queries.ts";

type Reach = PersonCode["reach"][number];

/** Where to write the agent, as the copy message names it. */
function whereOf(reach: readonly Reach[], anywhere: string): string {
  if (reach.length === 0) return anywhere;
  return reach
    .map((one) =>
      one.accountLabel === ""
        ? networkName(one.network)
        : `${networkName(one.network)} ${one.accountLabel}`,
    )
    .join(", ");
}

/** The code to send the agent from a messaging app, and where to write it. */
export function PersonCodeDialog({
  name,
  code,
  onClose,
}: {
  name: string;
  code: PersonCode;
  onClose: () => void;
}) {
  const { t } = useTranslation("manage");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const reach = code.reach;
  const message = t("addPerson.copyMessage", {
    name,
    code: code.code,
    where: whereOf(reach, t("addPerson.anywhere")),
  });
  async function copy() {
    const result = await copyText(message);
    if (!result.ok) {
      setCopied(false);
      setCopyError(result.error);
      return;
    }
    setCopyError(undefined);
    setCopied(true);
  }
  return (
    <GatewayDialog
      label={t("addPerson.codeTitle", { name })}
      narrow
      onClose={onClose}
    >
      <div className="flex flex-col gap-[13px] px-[34px] py-[21px]">
        <h2 className="h1">{t("addPerson.codeTitle", { name })}</h2>
        <div className="mono rounded-md bg-raised py-[13px] text-center text-[40px] font-semibold tracking-[0.25em]">
          {code.code}
        </div>
        {reach.length === 0 ? (
          <p className="t2 text-sm">{t("addPerson.noReach")}</p>
        ) : (
          <>
            <p className="t2 text-sm">{t("addPerson.reachHint", { name })}</p>
            <ul className="flex flex-col gap-2">
              {reach.map((one) => (
                <li
                  key={`${one.network}:${one.name}:${one.accountLabel}`}
                  className="flex items-center gap-[8px] rounded-md border border-line bg-surface px-[13px] py-2"
                >
                  <NetworkBadge network={one.network} size={24} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium">
                      {networkName(one.network)}
                    </span>
                    <span className="t3 truncate text-xs">
                      {one.accountLabel === ""
                        ? one.name
                        : `${one.name} · ${one.accountLabel}`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="t2 text-sm">{t("addPerson.expiry")}</p>
        {copyError ? (
          <p role="alert" className="m-err">
            {copyError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-[5px]">
          <Button variant="secondary" onClick={() => void copy()}>
            {copied ? t("addPerson.copied") : t("addPerson.copy")}
          </Button>
          <Button variant="accent" onClick={onClose}>
            {t("addPerson.done")}
          </Button>
        </div>
      </div>
    </GatewayDialog>
  );
}

/** Add a person without a felis account: a name, a role, then a code. */
export function AddPersonDialog({
  workspaceId,
  roles,
  onClose,
}: {
  workspaceId: string;
  roles: readonly Role[];
  onClose: () => void;
}) {
  const { t } = useTranslation("manage");
  const [name, setName] = useState("");
  const [roleId, setRoleId] = useState("");
  const [created, setCreated] = useState<{ name: string; code: PersonCode }>();
  const add = useAddPerson(workspaceId);
  if (created !== undefined) {
    return (
      <PersonCodeDialog
        name={created.name}
        code={created.code}
        onClose={onClose}
      />
    );
  }
  const submit = () => {
    const trimmed = name.trim();
    if (trimmed === "") return;
    add.mutate(
      { name: trimmed, roleId: roleId === "" ? null : roleId },
      { onSuccess: (code) => setCreated({ name: trimmed, code }) },
    );
  };
  return (
    <FormDialog
      title={t("addPerson.title")}
      submitLabel={t("addPerson.continue")}
      canSubmit={name.trim() !== ""}
      state={add}
      onSubmit={submit}
      onClose={onClose}
    >
      <label htmlFor="add-person-name" className="field label">
        {t("addPerson.name")}
        <Input
          id="add-person-name"
          value={name}
          placeholder={t("addPerson.namePlaceholder")}
          maxLength={80}
          autoComplete="off"
          autoFocus
          className="font-normal"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="field">
        <span className="label">{t("addPerson.role")}</span>
        <Select
          label={t("addPerson.role")}
          value={roleId}
          options={[
            { id: "", label: t("addPerson.noRole") },
            ...roles.map((role) => ({
              id: role.id,
              label: role.name,
              icon: <RoleDot color={role.color} />,
            })),
          ]}
          onChange={setRoleId}
        />
      </div>
      <p className="m-none">{t("addPerson.hint")}</p>
    </FormDialog>
  );
}
