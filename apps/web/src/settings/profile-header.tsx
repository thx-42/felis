import type { Profile } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { Dither } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { Row } from "../kit/row.tsx";
import { Face } from "../shell/faces.tsx";
import { Button } from "../ui/button.tsx";

export type PictureControl = {
  busy: boolean;
  error: string | undefined;
  onFile: (file: File) => void;
  onRemove: () => void;
};

function FileButton({
  label,
  busy,
  onFile,
}: {
  label: string;
  busy: boolean;
  onFile: (file: File) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <label className="btn btn-sm relative">
      {t("profile.change")}
      <input
        type="file"
        aria-label={label}
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = "";
        }}
      />
    </label>
  );
}

export function PictureRow({
  title,
  label,
  remove,
  control,
}: {
  title: string;
  label: string;
  /** Set when there is something to remove. */
  remove: string | undefined;
  control: PictureControl;
}) {
  return (
    <Row
      title={title}
      text={
        control.error === undefined ? undefined : (
          <span role="alert" className="text-danger">
            {control.error}
          </span>
        )
      }
      aside={
        <span className="flex gap-[5px]">
          {remove === undefined ? null : (
            <Button
              variant="ghost"
              size="sm"
              disabled={control.busy}
              onClick={control.onRemove}
            >
              {remove}
            </Button>
          )}
          <FileButton
            label={label}
            busy={control.busy}
            onFile={control.onFile}
          />
        </span>
      }
    />
  );
}

/** The photo, the banner and the cat: one line each. */
export function ProfileLooks({
  profile,
  photo,
  banner,
}: {
  profile: Profile;
  photo: PictureControl;
  banner: PictureControl;
}) {
  const { t } = useTranslation("settings");
  return (
    <>
      <PictureRow
        title={t("profile.photoLine")}
        label={t("profile.choosePhoto")}
        remove={
          profile.avatarUrl === null ? undefined : t("profile.removePhoto")
        }
        control={photo}
      />
      <PictureRow
        title={t("profile.bannerLine")}
        label={t("profile.chooseBanner")}
        remove={
          profile.bannerUrl === null ? undefined : t("profile.removeBanner")
        }
        control={banner}
      />
      <Row
        title={t("profile.catLine")}
        text={t("profile.catHint")}
        aside={
          <Link
            to="/settings"
            search={{ section: "chat" }}
            replace
            aria-label={t("profile.editCat")}
            className="m-bt m-sm no-underline"
          >
            {t("profile.catOpen")}
          </Link>
        }
      />
    </>
  );
}

/** Oneself as the others see it: the face, the name, the banner behind. */
export function ProfileHeader({
  profile,
  children,
}: {
  profile: Profile;
  children?: ReactNode;
}) {
  const hue = profile.appearance?.hue ?? hueFor(profile.id);
  return (
    <div className="m-pan m-flx m-prh" style={skin({ h: hue })}>
      {profile.bannerUrl === null ? (
        <Dither />
      ) : (
        <ProfileBanner url={profile.bannerUrl} hue={hue} />
      )}
      <Face human size={64} who={{ ...profile, name: profile.displayName }} />
      <span className="m-gr">
        <h3>{profile.displayName}</h3>
        <p>@{profile.handle}</p>
      </span>
      {children}
    </div>
  );
}
