import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { AvatarCropDialog } from "../settings/avatar-crop-dialog.tsx";
import type { CropRect } from "../settings/crop.ts";
import { AccountPhoto } from "./account-photo.tsx";

function AccountFields({
  displayName,
  handle,
  photo,
  onDisplayName,
  onHandle,
}: {
  displayName: string;
  handle: string;
  /** The photo button, beside the display name. */
  photo: ReactNode;
  onDisplayName: (value: string) => void;
  onHandle: (value: string) => void;
}) {
  const { t } = useTranslation("auth");
  return (
    <>
      <div className="m-idrow">
        {photo}
        <label htmlFor="install-display-name" className="m-field">
          <span className="m-lb">{t("fields.displayName")}</span>
          <input
            id="install-display-name"
            value={displayName}
            onChange={(event) => onDisplayName(event.target.value)}
            autoComplete="nickname"
            maxLength={64}
            className="m-fld"
          />
        </label>
      </div>
      <label htmlFor="install-handle" className="m-field">
        <span className="m-lb">{t("fields.handle")}</span>
        <input
          id="install-handle"
          value={handle}
          onChange={(event) =>
            onHandle(event.target.value.replace(/^@/, "").toLowerCase())
          }
          autoComplete="off"
          spellCheck={false}
          maxLength={32}
          className="m-fld m-mono"
        />
      </label>
    </>
  );
}

function PhotoField({
  displayName,
  handle,
  photo,
  onPhoto,
}: {
  displayName: string;
  handle: string;
  photo: { file: File; area: CropRect } | undefined;
  onPhoto: (photo: { file: File; area: CropRect } | undefined) => void;
}) {
  const [pending, setPending] = useState<File>();
  return (
    <>
      <AccountPhoto
        displayName={displayName}
        handle={handle}
        file={photo?.file}
        onFile={setPending}
      />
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
    </>
  );
}

/** Photo, name and handle: who one is. */
export function IdentityFields({
  photo,
  onPhoto,
  ...fields
}: {
  displayName: string;
  handle: string;
  photo: { file: File; area: CropRect } | undefined;
  onDisplayName: (value: string) => void;
  onHandle: (value: string) => void;
  onPhoto: (photo: { file: File; area: CropRect } | undefined) => void;
}) {
  return (
    <AccountFields
      {...fields}
      photo={
        <PhotoField
          displayName={fields.displayName}
          handle={fields.handle}
          photo={photo}
          onPhoto={onPhoto}
        />
      }
    />
  );
}
