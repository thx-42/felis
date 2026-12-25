import { profileSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Box } from "../kit/bits.tsx";
import { api } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { MainAgentRow } from "../shell/main-agent-row.tsx";
import { AvatarCropDialog } from "./avatar-crop-dialog.tsx";
import type { CropRect } from "./crop.ts";
import { errorText } from "./errors.ts";
import { type ProfileDraft, ProfileFields } from "./profile-form.tsx";
import {
  type PictureControl,
  ProfileHeader,
  ProfileLooks,
} from "./profile-header.tsx";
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

/** Oneself: the face, the words, and the agent always at hand. */
export function ProfileSection({ draft }: { draft: ProfileDraft }) {
  const me = useMe();
  const { upload, remove } = useAvatar();
  const banner = useBanner();
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState<File>();

  if (me.isError) {
    return (
      <p role="alert" className="m-err">
        {errorText(me.error)}
      </p>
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

  const control = (
    {
      upload: up,
      remove: off,
    }: ReturnType<typeof useAvatar | typeof useBanner>,
    onFile: (file: File) => void,
  ): PictureControl => ({
    busy: up.isPending || off.isPending,
    error: (up.error ?? off.error)?.message,
    onFile,
    onRemove: () => off.mutate(),
  });
  return (
    <>
      <ProfileHeader profile={profile} />
      <Box>
        <ProfileFields draft={draft} />
        <ProfileLooks
          profile={profile}
          photo={control({ upload, remove }, (file) => {
            setNotice(undefined);
            setPending(file);
          })}
          banner={control(banner, (file) => banner.upload.mutate(file))}
        />
      </Box>
      {notice === undefined ? null : (
        <p role="status" className="m-err">
          {notice}
        </p>
      )}
      <MainAgentRow />
      {pending === undefined ? null : (
        <AvatarCropDialog
          file={pending}
          onConfirm={(area) => void confirmCrop(area)}
          onCancel={() => setPending(undefined)}
        />
      )}
    </>
  );
}
