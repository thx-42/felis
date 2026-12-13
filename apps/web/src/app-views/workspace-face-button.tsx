import { meSchema, type Workspace } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { uploadWorkspacePhoto } from "../settings/upload-avatar.ts";
import { WorkspaceFace } from "../ui/workspace-face.tsx";
import {
  type FaceChoice,
  FaceFields,
  lookOf,
  startingChoice,
} from "./face-choice.tsx";
import { FormDialog } from "./form-dialog.tsx";

/** A photo is uploaded; anything else replaces it. */
async function save(workspaceId: string, choice: FaceChoice): Promise<void> {
  // The new photo takes the place of the old one: sending it first means a
  // refused photo leaves the old one where it was.
  if (choice.kind === "image" && choice.photo !== undefined) {
    const { file, area } = choice.photo;
    await uploadWorkspacePhoto(workspaceId, file, area);
    return;
  }
  await api(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/look`,
    meSchema,
    { method: "PUT", body: lookOf(choice) },
  );
}

function FaceDialog({
  workspace,
  onClose,
}: {
  workspace: Workspace;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState(() => startingChoice(workspace));
  const mutation = useMutation({
    mutationFn: () => save(workspace.id, choice),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      onClose();
    },
  });
  // Keeping the stored photo changes nothing; a photo tab without one cannot.
  const keptPhoto = choice.kind === "image" && choice.photo === undefined;
  return (
    <FormDialog
      large
      title={t("face.title")}
      submitLabel={t("face.submit")}
      canSubmit={!keptPhoto}
      state={mutation}
      onSubmit={() => mutation.mutate()}
      onClose={onClose}
    >
      <FaceFields
        name={workspace.name}
        current={workspace.avatarUrl}
        choice={choice}
        onChange={setChoice}
      />
    </FormDialog>
  );
}

/** The workspace's face beside its name; a click changes it. */
export function WorkspaceFaceButton({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const [open, setOpen] = useState(false);
  const workspace = useMe().data?.workspaces.find(
    (entry) => entry.id === workspaceId,
  );
  if (workspace === undefined) return null;
  return (
    <>
      <button
        type="button"
        aria-label={t("face.title")}
        title={t("face.title")}
        onClick={() => setOpen(true)}
        className="relative grid size-10 flex-none place-items-center overflow-hidden rounded-md bg-raised text-base font-semibold text-ink hover:bg-hover"
      >
        <WorkspaceFace workspace={workspace} />
      </button>
      {open ? (
        <FaceDialog workspace={workspace} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
