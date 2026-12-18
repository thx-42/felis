import {
  handleSchema,
  type Profile,
  profileSchema,
  type UpdateProfile,
} from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";
import { useHandleAvailability } from "../onboarding/queries.ts";
import { Input } from "../ui/input.tsx";
import { errorText } from "./errors.ts";
import { useProfileSaved } from "./profile-saved.ts";

type Fields = { name: string; handle: string; description: string };

function fieldsOf(profile: Profile): Fields {
  return {
    name: profile.displayName,
    handle: profile.handle,
    description: profile.description ?? "",
  };
}

/** What the new handle says: free, taken, or badly written. */
function handleHint(
  handle: string,
  current: string,
  available: boolean | undefined,
) {
  if (handle === current) return i18n.t("settings:profile.hints.unchanged");
  if (!handleSchema.safeParse(handle).success) {
    return i18n.t("settings:profile.hints.invalid");
  }
  if (available === false) {
    return i18n.t("settings:profile.hints.taken", { handle });
  }
  return i18n.t("settings:profile.hints.changed");
}

/**
 * The profile being edited: pseudo, handle, description (D-043). Saved
 * together from the unsaved-changes bar.
 */
export function useProfileDraft(profile: Profile) {
  const [fields, setFields] = useState(() => fieldsOf(profile));
  const [error, setError] = useState<string>();
  const onSuccess = useProfileSaved();
  const save = useMutation({
    mutationFn: (body: UpdateProfile) =>
      api("/api/me", profileSchema, { method: "PATCH", body }),
    onSuccess,
  });
  const free = useHandleAvailability(
    fields.handle === profile.handle ? "" : fields.handle,
  );
  const patch: UpdateProfile = {
    ...(fields.name.trim() !== profile.displayName && {
      displayName: fields.name.trim(),
    }),
    ...(fields.handle !== profile.handle && { handle: fields.handle }),
    ...(fields.description.trim() !== (profile.description ?? "") && {
      description: fields.description.trim(),
    }),
  };
  const handleOk =
    fields.handle === profile.handle ||
    (handleSchema.safeParse(fields.handle).success &&
      free.data?.available === true);
  return {
    fields,
    hint: handleHint(fields.handle, profile.handle, free.data?.available),
    set: (change: Partial<Fields>) =>
      setFields((current) => ({ ...current, ...change })),
    dirty: Object.keys(patch).length > 0,
    saving: save.isPending,
    error,
    reset: () => {
      setError(undefined);
      setFields(fieldsOf(profile));
    },
    async save() {
      setError(undefined);
      if (fields.name.trim() === "" || !handleOk) {
        setError(i18n.t("settings:profile.invalid"));
        return;
      }
      try {
        await save.mutateAsync(patch);
      } catch (failure) {
        setError(errorText(failure));
      }
    },
  };
}

export type ProfileDraft = ReturnType<typeof useProfileDraft>;

/** Pseudo, handle and description; no button: the bar saves them. */
export function ProfileFields({ draft }: { draft: ProfileDraft }) {
  const { t } = useTranslation("settings");
  const { fields, set } = draft;
  return (
    <div className="flex flex-col gap-4">
      <label htmlFor="profile-name" className="field">
        <span className="label">{t("profile.name")}</span>
        <Input
          id="profile-name"
          value={fields.name}
          onChange={(e) => set({ name: e.target.value })}
          maxLength={64}
          autoComplete="nickname"
          className="font-normal"
        />
      </label>
      <label htmlFor="profile-handle" className="field">
        <span className="label">{t("profile.handle")}</span>
        <span className="flex items-center gap-1.5">
          <span className="text-ink-3">@</span>
          <Input
            id="profile-handle"
            value={fields.handle}
            onChange={(e) => set({ handle: e.target.value.toLowerCase() })}
            maxLength={32}
            autoComplete="username"
            className="mono min-w-0 flex-1"
          />
        </span>
        <span className="t3 text-xs">{draft.hint}</span>
      </label>
      <label htmlFor="profile-description" className="field">
        <span className="label">{t("profile.description")}</span>
        <textarea
          id="profile-description"
          value={fields.description}
          onChange={(e) => set({ description: e.target.value })}
          maxLength={120}
          placeholder={t("profile.descriptionPlaceholder")}
          rows={3}
          className="textarea text-sm"
        />
      </label>
    </div>
  );
}
