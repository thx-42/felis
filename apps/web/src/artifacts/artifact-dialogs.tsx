import type { ArtifactSummary } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import {
  useArtifacts,
  useChangeArtifact,
  useDeleteArtifact,
} from "./queries.ts";
import { useArtifactConversation } from "./use-artifact-conversation.ts";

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
      <label className="m-mkfield">
        <span className="m-lb" style={{ margin: 0 }}>
          {t("panel.renamePrompt")}
        </span>
        <input
          className="m-fld"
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
  // Null for someone else's private one, which stays theirs.
  const own = useArtifactConversation(artifact.id).data?.threadId;
  // Its own conversation goes with it, unless another was born there (D-245).
  const conversationGoes =
    own != null &&
    !list.data?.artifacts.some(
      (one) => one.id !== artifact.id && one.threadId === own,
    );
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
      <p className="m-mkfield">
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
