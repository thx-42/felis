import type { SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { CardIcon } from "../chat/card-header.tsx";
import { Button } from "../ui/button.tsx";

/** The banner, with the close button as far from the top as from the right. */
export function ProfileTop({
  member,
  onClose,
}: {
  member: SidebarMember;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="relative">
      <ProfileBanner
        url={member.bannerUrl ?? null}
        hue={member.appearance?.hue}
        className="rounded-t-xl max-md:rounded-none"
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("profileCard.close")}
        className="absolute right-3 top-3 bg-bg/60"
        onClick={onClose}
      >
        <CardIcon name="close" size={16} />
      </Button>
    </div>
  );
}
