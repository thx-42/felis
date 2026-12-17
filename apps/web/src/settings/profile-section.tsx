import { type Profile, profileSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { type ChangeEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { Button } from "../ui/button.tsx";
import { Card, CardTitle } from "../ui/card.tsx";
import { AvatarCropDialog } from "./avatar-crop-dialog.tsx";
import type { CropRect } from "./crop.ts";
import { errorText } from "./errors.ts";
import { type ProfileDraft, ProfileFields } from "./profile-form.tsx";
import { useProfileSaved } from "./profile-saved.ts";
import { uploadAvatar } from "./upload-avatar.ts";
import { uploadBanner } from "./upload-banner.ts";

function useAvatar() {
  const onSuccess = useProfileSaved();
  const upload = useMutation({
    mutationFn: ({ file, area }: { file: File; area: CropRect }) =>
      uploadAvatar(file, area),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: () =>
      api("/api/me/avatar", profileSchema, { method: "DELETE" }),
    onSuccess,
  });
  return { upload, remove };
}

function useBanner() {
  const onSuccess = useProfileSaved();
  const upload = useMutation({
    mutationFn: (file: File) => uploadBanner(file),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: () =>
      api("/api/me/banner", profileSchema, { method: "DELETE" }),
    onSuccess,
  });
  return { upload, remove };
}

function Avatar({
  profile,
  onFile,
  onRemove,
  busy,
  error,
}: {
  profile: Profile;
  onFile: (file: File) => void;
  onRemove: () => void;
  busy: boolean;
  error: string | undefined;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex items-center gap-3">
      {profile.avatarUrl === null ? (
        <CatAvatar
          seed={profile.handle}
          kind="human"
          size={64}
          appearance={profile.appearance}
        />
      ) : (
        <img
          src={profile.avatarUrl}
          alt={t("profile.avatarAlt", { name: profile.displayName })}
          width={64}
          height={64}
          className="size-16 rounded-full border border-line-2 object-cover"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn btn-sm cursor-pointer">
          {t("profile.choosePhoto")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const file = event.target.files?.[0];
              if (file) onFile(file);
              event.target.value = "";
            }}
          />
        </label>
        {profile.avatarUrl === null ? null : (
          <Button variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
            {t("profile.removePhoto")}
          </Button>
        )}
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function Banner({
  profile,
  onFile,
  onRemove,
  busy,
  error,
}: {
  profile: Profile;
  onFile: (file: File) => void;
  onRemove: () => void;
  busy: boolean;
  error: string | undefined;
}) {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-col gap-2">
      <ProfileBanner
        url={profile.bannerUrl}
        hue={profile.appearance?.hue}
        className="h-40 rounded-xl border"
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn btn-sm cursor-pointer">
          {t("profile.chooseBanner")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const file = event.target.files?.[0];
              if (file) onFile(file);
              event.target.value = "";
            }}
          />
        </label>
        {profile.bannerUrl === null ? null : (
          <Button variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
            {t("profile.removeBanner")}
          </Button>
        )}
      </div>
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProfileSection({ draft }: { draft: ProfileDraft }) {
  const { t } = useTranslation("settings");
  const me = useMe();
  const { upload, remove } = useAvatar();
  const banner = useBanner();
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState<File>();

  if (me.isError) {
    return (
      <Card>
        <p role="alert" className="text-sm text-danger">
          {errorText(me.error)}
        </p>
      </Card>
    );
  }
  const profile = me.data?.user;
  if (profile === undefined) return null;

  async function confirmCrop(area: CropRect) {
    const file = pending;
    if (file === undefined) return;
    setPending(undefined);
    setNotice(undefined);
    try {
      await upload.mutateAsync({ file, area });
    } catch (failure) {
      setNotice(errorText(failure));
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <CardTitle>{t("profile.title")}</CardTitle>
      <Banner
        profile={profile}
        busy={banner.upload.isPending || banner.remove.isPending}
        error={
          banner.upload.isError
            ? errorText(banner.upload.error)
            : banner.remove.isError
              ? errorText(banner.remove.error)
              : undefined
        }
        onFile={(file) => banner.upload.mutate(file)}
        onRemove={() => banner.remove.mutate()}
      />
      <Avatar
        profile={profile}
        busy={upload.isPending || remove.isPending}
        error={
          upload.isError
            ? errorText(upload.error)
            : remove.isError
              ? errorText(remove.error)
              : undefined
        }
        onFile={(file) => {
          setNotice(undefined);
          setPending(file);
        }}
        onRemove={() => remove.mutate()}
      />
      <ProfileFields draft={draft} />
      {notice === undefined ? null : (
        <p role="status" className="text-sm text-ink-3">
          {notice}
        </p>
      )}
      {pending === undefined ? null : (
        <AvatarCropDialog
          file={pending}
          onConfirm={(area) => void confirmCrop(area)}
          onCancel={() => setPending(undefined)}
        />
      )}
    </Card>
  );
}
