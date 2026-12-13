import { handleSchema, profileSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { IdentityFields } from "../auth/identity-fields.tsx";
import {
  checkNewPassword,
  NewPasswordFields,
} from "../auth/password-fields.tsx";
import { desktopBridge } from "../desktop/bridge.ts";
import { api } from "../lib/api.ts";
import type { CropRect } from "../settings/crop.ts";
import { uploadAvatar } from "../settings/upload-avatar.ts";
import { Button } from "../ui/button.tsx";
import { OnboardingLayout } from "./onboarding-layout.tsx";
import { useMe } from "./queries.ts";

/** Asked only where the Mac app made the account with a password of its own. */
function useNeedsPassword() {
  return useQuery({
    queryKey: ["needs-password"],
    // An older Mac app has no such method: nothing to ask then.
    queryFn: async () => {
      const bridge = desktopBridge();
      if (typeof bridge?.needsPassword !== "function") return false;
      return await bridge.needsPassword();
    },
  }).data;
}

function ProfileForm({
  initial,
  needsPassword,
}: {
  initial: Record<"name" | "handle", string>;
  needsPassword: boolean;
}) {
  const { t } = useTranslation("onboarding");
  const { t: tAuth } = useTranslation("auth");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(initial.name);
  const [handle, setHandle] = useState(initial.handle);
  const [photo, setPhoto] = useState<{ file: File; area: CropRect }>();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [invalid, setInvalid] = useState<string>();
  const save = useMutation({
    mutationFn: async () => {
      await api("/api/me", profileSchema, {
        method: "PATCH",
        body: { displayName: displayName.trim(), handle },
      });
      if (photo !== undefined) await uploadAvatar(photo.file, photo.area);
      if (needsPassword) await desktopBridge()?.setPassword(password);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await navigate({ to: "/welcome" });
    },
  });
  const valid =
    displayName.trim() !== "" && handleSchema.safeParse(handle).success;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = needsPassword
      ? checkNewPassword(password, confirmation)
      : undefined;
    setInvalid(problem);
    if (valid && problem === undefined) save.mutate();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <IdentityFields
        displayName={displayName}
        handle={handle}
        photo={photo}
        onDisplayName={setDisplayName}
        onHandle={setHandle}
        onPhoto={setPhoto}
      />
      {valid ? null : (
        <p className="t3 text-xs">{tAuth("install.handleHint")}</p>
      )}
      {needsPassword ? (
        <NewPasswordFields
          idPrefix="profile"
          password={password}
          confirmation={confirmation}
          onPassword={setPassword}
          onConfirmation={setConfirmation}
        />
      ) : null}
      {invalid === undefined && save.error === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {invalid ?? t("profile.failed")}
        </p>
      )}
      <Button
        type="submit"
        variant="accent"
        size="lg"
        className="w-full"
        disabled={!valid || save.isPending}
      >
        {t("providers.continue")}
      </Button>
    </form>
  );
}

/**
 * The first step where the account already exists: the Mac app creates it from
 * the names macOS knows, and the person makes it theirs.
 */
export function ProfilePage() {
  const { t } = useTranslation("onboarding");
  const user = useMe().data?.user;
  const needsPassword = useNeedsPassword();
  return (
    <OnboardingLayout step={1} title={t("profile.title")}>
      {user === undefined || needsPassword === undefined ? null : (
        <ProfileForm
          initial={{ name: user.displayName, handle: user.handle }}
          needsPassword={needsPassword}
        />
      )}
    </OnboardingLayout>
  );
}
