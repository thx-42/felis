import type { ArtifactSummary } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
import {
  useArtifacts,
  useChangeArtifact,
  useDeleteArtifact,
} from "./queries.ts";

export function RenameDialog({
  artifact,
  onClose,
}: {
  artifact: ArtifactSummary;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const change = useChangeArtifact(artifact.id);
  const [title, setTitle] = useState(artifact.title);
  return (
    <FormDialog
      title={t("panel.rename")}
      submitLabel={t("panel.rename")}
      canSubmit={title.trim() !== ""}
      state={change}
      onSubmit={() =>
        change.mutate({ title: title.trim() }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <label className="grid gap-1 text-sm">
        {t("panel.renamePrompt")}
        <input
          className={fieldClass}
          value={title}
          maxLength={120}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
    </FormDialog>
  );
}

export function DeleteDialog({
  artifact,
  onClose,
  onDeleted,
}: {
  artifact: ArtifactSummary;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const remove = useDeleteArtifact(artifact.id);
  const list = useArtifacts(artifact.workspaceId, { fresh: true });
  const { threadId } = artifact;
  // The last one made in its conversation takes it along (D-241).
  const conversationGoes =
    list.data?.making.some((entry) => entry.threadId === threadId) &&
    list.data.artifacts.filter((one) => one.threadId === threadId).length === 1;
  return (
    <FormDialog
      title={t("panel.delete")}
      submitLabel={t("panel.delete")}
      danger
      canSubmit={!list.isPending}
      state={remove}
      onSubmit={() => remove.mutate(undefined, { onSuccess: onDeleted })}
      onClose={onClose}
    >
      <p className="text-sm">
        {t("panel.deleteConfirm", { title: artifact.title })}
        {conversationGoes ? ` ${t("making.deleteToo")}` : null}
      </p>
    </FormDialog>
  );
}

/** Each file of a version, saved as it is. */
export function downloadFiles(files: { path: string; content: string }[]) {
  for (const file of files) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([file.content]));
    link.download = file.path.replaceAll("/", "_");
    link.click();
    URL.revokeObjectURL(link.href);
  }
}
