import {
  type AgentAppearance,
  type Profile,
  profileSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { defaultAppearance } from "../avatar/cat.ts";
import { CatStudio } from "../avatar/cat-studio.tsx";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { errorText } from "./errors.ts";

function useSaveCat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (appearance: AgentAppearance) =>
      api("/api/me/appearance", profileSchema, {
        method: "PUT",
        body: { appearance },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["sidebar"] });
    },
  });
}

function Studio({ profile }: { profile: Profile }) {
  const { t } = useTranslation("settings");
  const saved =
    profile.appearance ?? defaultAppearance(profile.handle, "human");
  const [draft, setDraft] = useState(saved);
  const save = useSaveCat();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold">{t("cat.title")}</h2>
        <p className="text-sm text-ink-3">
          {t(profile.avatarUrl === null ? "cat.hint" : "cat.photoHint")}
        </p>
      </div>
      <CatStudio
        seed={profile.handle}
        kind="human"
        appearance={draft}
        onChange={setDraft}
      />
      {/* Keep the mobile save bar in flow so it never covers the face choices. */}
      <div className="md:contents">
        <UnsavedBar
          dirty={dirty}
          saving={save.isPending}
          error={save.isError ? errorText(save.error) : undefined}
          onReset={() => {
            save.reset();
            setDraft(saved);
          }}
          onSave={() => save.mutate(draft)}
        />
      </div>
    </div>
  );
}

export function CatPage() {
  const { t } = useTranslation(["settings", "common"]);
  const profile = useMe().data?.user;
  if (profile === undefined)
    return <p className="text-sm text-ink-3">{t("common:loading")}</p>;
  return <Studio key={profile.id} profile={profile} />;
}
