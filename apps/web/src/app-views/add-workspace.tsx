import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import {
  useWorkspaceForm,
  WorkspaceFields,
} from "../onboarding/workspace-fields.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { FormDialog } from "./form-dialog.tsx";

export function NewWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("shell");
  const navigate = useNavigate();
  const agents = useAgents();
  const form = useWorkspaceForm((workspace) => {
    onClose();
    return navigate({
      to: agents.data?.agents.some((agent) => agent.personal)
        ? "/w/$workspaceId"
        : "/welcome/$workspaceId/providers",
      params: { workspaceId: workspace.id },
    });
  });
  return (
    <FormDialog
      title={t("newWorkspace.title")}
      submitLabel={t("newWorkspace.submit")}
      canSubmit={!agents.isPending && form.name.trim() !== ""}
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
