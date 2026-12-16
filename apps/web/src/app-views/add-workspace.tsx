import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useWorkspaceForm,
  WorkspaceFields,
} from "../onboarding/workspace-fields.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { FormDialog } from "./form-dialog.tsx";

/** The pop-up; then the new workspace's model and first agent. */
function NewWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("shell");
  const navigate = useNavigate();
  const form = useWorkspaceForm((workspace) => {
    onClose();
    return navigate({
      to: "/welcome/$workspaceId/providers",
      params: { workspaceId: workspace.id },
    });
  });
  return (
    <FormDialog
      title={t("newWorkspace.title")}
      submitLabel={t("newWorkspace.submit")}
      canSubmit={form.name.trim() !== ""}
      state={form.mutation}
      onSubmit={() => form.mutation.mutate()}
      onClose={onClose}
    >
      <WorkspaceFields form={form} />
    </FormDialog>
  );
}

/** The "+" that creates a workspace. */
export function AddWorkspace({ className }: { className: string }) {
  const { t } = useTranslation("shell");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-tour="add-workspace"
        aria-label={t("newWorkspace.title")}
        title={t("newWorkspace.title")}
        onClick={() => setOpen(true)}
        className={className}
      >
        <PlusIcon />
      </button>
      {open ? <NewWorkspaceDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}
