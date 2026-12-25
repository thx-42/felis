import {
  type AgentAppearance,
  type Profile,
  profileSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { defaultAppearance } from "../avatar/cat.ts";
import { CatStudioPage } from "../avatar/cat-studio.tsx";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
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

function Dressing({
  profile,
  onBack,
}: {
  profile: Profile;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  const saved =
    profile.appearance ?? defaultAppearance(profile.handle, "human");
  const [draft, setDraft] = useState(saved);
  const save = useSaveCat();
  return (
    <CatStudioPage
      title={t("sections.chat")}
      note={t(profile.avatarUrl === null ? "cat.hint" : "cat.photoHint")}
      seed={profile.handle}
      kind="human"
      appearance={draft}
      onChange={setDraft}
      dirty={JSON.stringify(draft) !== JSON.stringify(saved)}
      saving={save.isPending}
      error={save.isError ? errorText(save.error) : undefined}
      onBack={onBack}
      onKeep={() => save.mutate(draft, { onSuccess: onBack })}
    />
  );
}

/** One's own cat, on the whole window. */
export function CatPage({ onBack }: { onBack: () => void }) {
  const profile = useMe().data?.user;
  if (profile === undefined) return null;
  return <Dressing key={profile.id} profile={profile} onBack={onBack} />;
}
