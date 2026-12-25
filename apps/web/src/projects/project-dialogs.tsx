import type { Project } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { deleteConfirmed } from "./project-form.ts";
import { ProjectSettingsDialog } from "./project-settings-dialog.tsx";
import { useArchiveProject, useDeleteProject } from "./queries.ts";

type DialogProps = {
  workspaceId: string;
  project: Project;
  onClose: () => void;
};

/** Confirms archiving, and says what is kept. */
export function ArchiveProjectDialog({
  workspaceId,
  project,
  onClose,
}: DialogProps) {
  const { t } = useTranslation("projects");
  const archive = useArchiveProject(workspaceId);
  return (
    <FormDialog
      title={t("archive.title", { name: project.name })}
      submitLabel={t("archive.submit")}
      state={archive}
      onSubmit={() => archive.mutate(project.id, { onSuccess: onClose })}
      onClose={onClose}
    >
      <p className="m-hint2 m-code-confirmtext">{t("archive.body")}</p>
    </FormDialog>
  );
}

/** Deleting needs the project's name typed back. */
export function DeleteProjectDialog({
  workspaceId,
  project,
  onClose,
}: DialogProps) {
  const { t } = useTranslation("projects");
  const remove = useDeleteProject(workspaceId);
  const [typed, setTyped] = useState("");
  return (
    <FormDialog
      title={t("delete.title", { name: project.name })}
      submitLabel={t("delete.submit")}
      danger
      canSubmit={deleteConfirmed(project, typed)}
      state={remove}
      onSubmit={() => remove.mutate(project, { onSuccess: onClose })}
      onClose={onClose}
    >
      <label className="m-code-confirm">
        <span className="m-lb">{t("delete.confirm")}</span>
        <input
          className="m-fld"
          aria-label={t("delete.confirm")}
          placeholder={t("delete.confirm")}
          value={typed}
          maxLength={128}
          autoComplete="off"
          onChange={(event) => setTyped(event.target.value)}
        />
      </label>
    </FormDialog>
  );
}

export type CardDialog = {
  kind: "settings" | "archive" | "delete";
  project: Project;
};

/** The dialog opened from a card's menu. */
export function CardDialogs({
  workspaceId,
  dialog,
  onClose,
}: {
  workspaceId: string;
  dialog: CardDialog;
  onClose: () => void;
}) {
  const props = { workspaceId, project: dialog.project, onClose };
  if (dialog.kind === "archive") return <ArchiveProjectDialog {...props} />;
  if (dialog.kind === "delete") return <DeleteProjectDialog {...props} />;
  return <ProjectSettingsDialog {...props} />;
}
