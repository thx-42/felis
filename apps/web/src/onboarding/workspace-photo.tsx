import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AvatarCropDialog } from "../settings/avatar-crop-dialog.tsx";
import type { CropRect } from "../settings/crop.ts";

export type PickedPhoto = { file: File; area: CropRect };

function useFileUrl(file: File | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (file === undefined) return setUrl(undefined);
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return url;
}

/** The workspace's tile; a click picks a photo and frames it. */
export function WorkspacePhoto({
  fallback,
  current,
  photo,
  onPhoto,
}: {
  /** Shown without a photo: the letter or emoji. */
  fallback: string;
  /** The photo already stored. */
  current?: string | null;
  photo: PickedPhoto | undefined;
  onPhoto: (photo: PickedPhoto) => void;
}) {
  const { t } = useTranslation("onboarding");
  const [pending, setPending] = useState<File>();
  const picked = useFileUrl(photo?.file);
  const url = picked ?? current;
  return (
    <div>
      <label
        title={t("workspace.photo")}
        className="relative grid size-14 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-md bg-raised text-2xl font-semibold text-ink shadow-[inset_0_0_0_1.5px_var(--ws)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent"
      >
        <span className="fade fade-down o-40 h-14 [--fade:var(--ws)]" />
        {url ? (
          <img
            src={url}
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <span className="relative">{fallback}</span>
        )}
        <span className="sr-only">{t("workspace.photo")}</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(event) => {
            setPending(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      {pending === undefined ? null : (
        <AvatarCropDialog
          file={pending}
          onConfirm={(area) => {
            onPhoto({ file: pending, area });
            setPending(undefined);
          }}
          onCancel={() => setPending(undefined)}
        />
      )}
    </div>
  );
}
