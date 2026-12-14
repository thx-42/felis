import type { GroupColor, RoleBook } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { Input } from "../ui/input.tsx";
import { useChangeRoles } from "./queries.ts";
import { RoleColors } from "./role-fields.tsx";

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
  const [name, setName] = useState("");
  const [color, setColor] = useState<GroupColor>("green");
  const change = useChangeRoles(workspaceId);
  const create = () =>
    change.mutate(
      { kind: "create", role: { name: name.trim(), color, memberIds: [] } },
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
