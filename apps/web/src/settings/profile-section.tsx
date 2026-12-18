import { profileSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api.ts";
import { columnsClass } from "../manage/frame.tsx";
import { useMe } from "../onboarding/queries.ts";
import { Card } from "../ui/card.tsx";
import { AvatarCropDialog } from "./avatar-crop-dialog.tsx";
import type { CropRect } from "./crop.ts";
import { errorText } from "./errors.ts";
import { SetCard } from "./kit.tsx";
import { type ProfileDraft, ProfileFields } from "./profile-form.tsx";
import { ProfileHeader } from "./profile-header.tsx";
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

export function ProfileSection({ draft }: { draft: ProfileDraft }) {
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
    <div className="flex flex-col gap-7">
      <ProfileHeader
        profile={profile}
        photoBusy={upload.isPending || remove.isPending}
        bannerBusy={banner.upload.isPending || banner.remove.isPending}
        photoError={
          upload.isError
            ? errorText(upload.error)
            : remove.isError
              ? errorText(remove.error)
              : undefined
        }
        bannerError={
          banner.upload.isError
            ? errorText(banner.upload.error)
            : banner.remove.isError
              ? errorText(banner.remove.error)
              : undefined
        }
        onPhoto={(file) => {
          setNotice(undefined);
          setPending(file);
        }}
        onBanner={(file) => banner.upload.mutate(file)}
        onRemovePhoto={() => remove.mutate()}
        onRemoveBanner={() => banner.remove.mutate()}
      />
      <div className={columnsClass}>
        <SetCard className="gap-4 p-5">
          <ProfileFields draft={draft} />
          {notice === undefined ? null : (
            <p role="status" className="text-sm text-ink-3">
              {notice}
            </p>
          )}
        </SetCard>
      </div>
      {pending === undefined ? null : (
        <AvatarCropDialog
          file={pending}
          onConfirm={(area) => void confirmCrop(area)}
          onCancel={() => setPending(undefined)}
        />
      )}
    </div>
  );
}
