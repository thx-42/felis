import {
  localeFlags,
  localeNames,
  locales,
  meSchema,
  type Workspace,
  type WorkspaceIdentity,
  workspaceIdentitySchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type FaceChoice,
  FaceFields,
  lookOf,
  startingChoice,
} from "../app-views/face-choice.tsx";
import { api } from "../lib/api.ts";
import { timeZones } from "../onboarding/form.ts";
import { uploadWorkspacePhoto } from "../settings/upload-avatar.ts";
import { Input } from "../ui/input.tsx";
import { Select } from "../ui/select.tsx";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { columnsClass, SettingsPane } from "./frame.tsx";

const zones = timeZones();

/** A photo is uploaded; any other face replaces it. */
async function saveFace(workspaceId: string, face: FaceChoice): Promise<void> {
  if (face.kind === "image") {
    if (face.photo === undefined) return;
    const { file, area } = face.photo;
    await uploadWorkspacePhoto(workspaceId, file, area);
    return;
  }
  await api(
    `/api/workspaces/${encodeURIComponent(workspaceId)}/look`,
    meSchema,
    { method: "PUT", body: lookOf(face) },
  );
}

const identityOf = (workspace: Workspace) => ({
  name: workspace.name,
  locale: workspace.locale,
  timezone: workspace.timezone,
});

/** What is typed, kept apart from what is stored until it is saved. */
function useDraft(workspace: Workspace) {
  const queryClient = useQueryClient();
  const [identity, setIdentity] = useState(() => identityOf(workspace));
  const [face, setFace] = useState<FaceChoice>();
  const faced = face !== undefined;
  const renamed =
    JSON.stringify(identity) !== JSON.stringify(identityOf(workspace));
  const reset = () => {
    setIdentity(identityOf(workspace));
    setFace(undefined);
  };
  const save = useMutation({
    mutationFn: async () => {
      if (face) await saveFace(workspace.id, face);
      if (!renamed) return;
      const body: WorkspaceIdentity = workspaceIdentitySchema.parse(identity);
      await api(
        `/api/workspaces/${encodeURIComponent(workspace.id)}`,
        meSchema,
        { method: "PATCH", body },
      );
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      setFace(undefined);
    },
  });
  return {
    identity,
    set: (change: Partial<ReturnType<typeof identityOf>>) =>
      setIdentity({ ...identity, ...change }),
    face: face ?? startingChoice(workspace),
    setFace,
    dirty: faced || renamed,
    reset,
    save,
  };
}

/** The workspace's name, face, agents' language and time. */
export function WorkspaceGeneral({
  workspace,
  onBack,
}: {
  workspace: Workspace;
  onBack: () => void;
}) {
  const { t } = useTranslation("manage");
  const draft = useDraft(workspace);
  const { identity, set, save } = draft;
  const nameless = identity.name.trim() === "";
  // The photo tab without a photo: nothing to put in its place yet.
  const faceless = draft.face.kind === "image" && !draft.face.photo;
  const noPhoto = faceless && !workspace.avatarUrl;
  return (
    <SettingsPane title={t("sections.general")} onBack={onBack}>
      <div className={columnsClass}>
        <div className="flex flex-col gap-5">
          <label htmlFor="workspace-name" className="field label">
            {t("name")}
            <Input
              id="workspace-name"
              value={identity.name}
              maxLength={64}
              autoComplete="off"
              className="font-normal"
              onChange={(event) => set({ name: event.target.value })}
            />
          </label>
          <div className="field">
            <span className="label">{t("general.face")}</span>
            <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
              <FaceFields
                name={identity.name}
                current={workspace.avatarUrl}
                choice={draft.face}
                onChange={draft.setFace}
              />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-5">
          <div className="field label">
            {t("general.locale")}
            <Select
              label={t("general.locale")}
              value={identity.locale}
              options={locales.map((id) => ({
                id,
                label: `${localeFlags[id]} ${localeNames[id]}`,
              }))}
              onChange={(locale) => set({ locale })}
            />
          </div>
          <div className="field label">
            {t("general.timezone")}
            <Select
              label={t("general.timezone")}
              value={identity.timezone}
              options={zones.map((zone) => ({ id: zone, label: zone }))}
              onChange={(timezone) => set({ timezone })}
            />
          </div>
        </div>
      </div>
      <UnsavedBar
        dirty={draft.dirty}
        saving={save.isPending}
        blocked={nameless || noPhoto}
        error={
          nameless
            ? t("general.nameless")
            : noPhoto
              ? t("general.noPhoto")
              : save.error?.message
        }
        onReset={draft.reset}
        onSave={() => save.mutate()}
      />
    </SettingsPane>
  );
}
