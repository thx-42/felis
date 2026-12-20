import {
  type GroupColor,
  type RoleBook,
  type RolePreset,
  rolePresets,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { Input } from "../ui/input.tsx";
import { useChangeRoles } from "./queries.ts";
import { RoleColors } from "./role-fields.tsx";

function PresetChoice({
  value,
  onChange,
}: {
  value: RolePreset;
  onChange: (preset: RolePreset) => void;
}) {
  const { t } = useTranslation("manage");
  return (
    <fieldset className="field border-0 p-0">
      <legend className="label mb-1.5">{t("newRole.preset")}</legend>
      <div className="seg flex-wrap">
        {rolePresets.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={preset === value}
            className={cn(preset === value && "on")}
            onClick={() => onChange(preset)}
          >
            {t(`newRole.presets.${preset}`)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** A new role, the lowest of all: its members and rights come on its page. */
export function NewRoleDialog({
  workspaceId,
  onCreated,
  onClose,
}: {
  workspaceId: string;
  onCreated: (roleId: string | undefined) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("manage");
  const [preset, setPreset] = useState<RolePreset>("family");
  const [name, setName] = useState("");
  const [color, setColor] = useState<GroupColor>("green");
  const change = useChangeRoles(workspaceId);
  const choosePreset = (next: RolePreset) => {
    const labels = rolePresets.map((id) => t(`newRole.presets.${id}`));
    setPreset(next);
    if (name.trim() === "" || labels.includes(name)) {
      setName(t(`newRole.presets.${next}`));
    }
  };
  const create = () =>
    change.mutate(
      {
        kind: "create",
        role: { name: name.trim(), color, memberIds: [], preset },
      },
      {
        onSuccess: (book: RoleBook) => {
          onCreated(book.roles.at(-1)?.id);
          onClose();
        },
      },
    );
  return (
    <FormDialog
      title={t("newRole.title")}
      submitLabel={t("newRole.submit")}
      canSubmit={name.trim() !== ""}
      state={change}
      onSubmit={create}
      onClose={onClose}
    >
      <PresetChoice value={preset} onChange={choosePreset} />
      <label htmlFor="new-role-name" className="field label">
        {t("name")}
        <Input
          id="new-role-name"
          value={name}
          maxLength={40}
          autoComplete="off"
          autoFocus
          className="font-normal"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <RoleColors value={color} onChange={setColor} />
    </FormDialog>
  );
}
