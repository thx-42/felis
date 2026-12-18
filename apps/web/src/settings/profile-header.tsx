import type { Profile } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";

function FileButton({
  label,
  busy,
  onFile,
}: {
  label: string;
  busy: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label className="btn btn-sm cursor-pointer">
      {label}
      <input
        type="file"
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

/** The cat's editor, reached from a small pencil under the photo. */
function EditCat() {
  const { t } = useTranslation("settings");
  return (
    <Link
      to="/settings"
      search={{ section: "chat" }}
      replace
      aria-label={t("profile.editCat")}
      title={t("profile.editCat")}
      className="absolute -bottom-1 left-1/2 grid size-8 -translate-x-1/2 place-items-center rounded-full border border-line bg-surface text-ink-2 shadow-sm hover:bg-hover hover:text-ink"
    >
      <LineIcon d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3" className="size-4" />
    </Link>
  );
}

function Photo({ profile }: { profile: Profile }) {
  const { t } = useTranslation("settings");
  return (
    <span className="relative flex-none">
      <span className="grid size-[88px] place-items-center overflow-hidden rounded-full bg-raised ring-4 ring-surface">
        {profile.avatarUrl === null ? (
          <CatAvatar
            seed={profile.handle}
            kind="human"
            size={80}
            appearance={profile.appearance}
          />
        ) : (
          <img
            src={profile.avatarUrl}
            alt={t("profile.avatarAlt", { name: profile.displayName })}
            width={88}
            height={88}
            className="size-full object-cover"
          />
        )}
      </span>
      <EditCat />
    </span>
  );
}

function HeaderErrors({
  photoError,
  bannerError,
}: {
  photoError: string | undefined;
  bannerError: string | undefined;
}) {
  if (photoError === undefined && bannerError === undefined) return null;
  return (
    <div className="relative flex flex-col gap-1 px-[22px] pb-4">
      {photoError === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {photoError}
        </p>
      )}
      {bannerError === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {bannerError}
        </p>
      )}
    </div>
  );
}

export function ProfileHeader({
  profile,
  photoBusy,
  bannerBusy,
  photoError,
  bannerError,
  onPhoto,
  onBanner,
  onRemovePhoto,
  onRemoveBanner,
}: {
  profile: Profile;
  photoBusy: boolean;
  bannerBusy: boolean;
  photoError: string | undefined;
  bannerError: string | undefined;
  onPhoto: (file: File) => void;
  onBanner: (file: File) => void;
  onRemovePhoto: () => void;
  onRemoveBanner: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <article className="relative overflow-hidden rounded-lg border border-line bg-surface">
      <ProfileBanner
        url={profile.bannerUrl}
        hue={profile.appearance?.hue}
        className="h-[120px] rounded-none border-0"
      />
      <span
        aria-hidden="true"
        className="fade fade-corner o-15 pointer-events-none"
        style={{ "--fade": "var(--accent)" } as CSSProperties}
      />
      <div className="relative mt-[-44px] flex flex-wrap items-end gap-[18px] px-[22px] pb-5">
        <Photo profile={profile} />
        <span className="flex min-w-[200px] flex-1 flex-col pb-1">
          <strong className="truncate text-[22px] font-semibold tracking-[-0.02em]">
            {profile.displayName}
          </strong>
          <span className="t3 text-[13px]">@{profile.handle}</span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <FileButton
            label={t("profile.choosePhoto")}
            busy={photoBusy}
            onFile={onPhoto}
          />
          <FileButton
            label={t("profile.chooseBanner")}
            busy={bannerBusy}
            onFile={onBanner}
          />
          {profile.avatarUrl === null ? null : (
            <Button
              variant="ghost"
              size="sm"
              disabled={photoBusy}
              onClick={onRemovePhoto}
            >
              {t("profile.removePhoto")}
            </Button>
          )}
          {profile.bannerUrl === null ? null : (
            <Button
              variant="ghost"
              size="sm"
              disabled={bannerBusy}
              onClick={onRemoveBanner}
            >
              {t("profile.removeBanner")}
            </Button>
          )}
        </div>
      </div>
      <HeaderErrors photoError={photoError} bannerError={bannerError} />
    </article>
  );
}
