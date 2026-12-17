import { presenceChoiceSchema } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useMyPresence } from "../presence/queries.ts";
import { StatusDot } from "../presence/status-dot.tsx";
import { useTour } from "../tour/tour-context.tsx";

/**
 * Oneself, at the bottom of the rail: the photo opens the profile settings, the dot on its
 * corner the choice of statuses.
 */
export function UserPanel() {
  const { t } = useTranslation("shell");
  const { t: tourT } = useTranslation("onboarding");
  const { start } = useTour();
  const profile = useMe().data?.user;
  const { mine, choose } = useMyPresence();
  if (profile === undefined) return null;
  const member = {
    id: profile.id,
    kind: "human" as const,
    handle: profile.handle,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    ...(profile.appearance && { appearance: profile.appearance }),
  };
  return (
    <div
      data-tour="account"
      className="relative mt-1 pb-[env(safe-area-inset-bottom)]"
    >
      <Link
        to="/settings"
        search={{ section: "profile" }}
        title={t("user.editProfile")}
        className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <MemberAvatar member={member} size={36} />
        <span className="sr-only">{profile.displayName}</span>
      </Link>
      <span className="absolute -bottom-1 -right-1">
        <ButtonMenu
          label={t("status.change")}
          className="grid size-4 place-items-center rounded-full bg-panel"
          entries={[
            ...presenceChoiceSchema.options.map((choice) => ({
              label: `${choice === mine?.choice ? "✓ " : ""}${t(`status.choice.${choice}`)}`,
              onSelect: () => choose.mutate(choice),
            })),
            { label: tourT("tour.replay"), onSelect: start },
          ]}
        >
          <StatusDot status={mine?.status ?? "offline"} />
        </ButtonMenu>
      </span>
    </div>
  );
}
