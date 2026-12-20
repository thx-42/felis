import type { Profile } from "@felis/shared";
import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { columnsClass } from "../manage/frame.tsx";
import { useMe } from "../onboarding/queries.ts";
import { UnsavedBar } from "../ui/unsaved-bar.tsx";
import { AccountClaimSection } from "./account-claim.tsx";
import { AppearanceSection } from "./appearance-section.tsx";
import { MessagesSection } from "./messages-section.tsx";
import { NotificationsSection } from "./notifications-section.tsx";
import { useProfileDraft } from "./profile-form.tsx";
import { ProfileSection } from "./profile-section.tsx";
import { SecuritySection } from "./security-section.tsx";
import {
  menuSection,
  type SettingsSection,
  settingsPage,
} from "./settings-sections.ts";

/** One part of a page; the anchor of the older links (#appearance, #notifications…). */
function Section(props: { id: SettingsSection; children: ReactNode }) {
  return (
    <div id={props.id} className="min-w-0 scroll-mt-4">
      {props.children}
    </div>
  );
}

/** What a page of the account shows: the profile, the security, or the preferences. */
function PageSections({
  page,
  draft,
}: {
  page: SettingsSection;
  draft: ReturnType<typeof useProfileDraft>;
}) {
  if (page === "security") {
    return (
      <Section id="security">
        <SecuritySection />
      </Section>
    );
  }
  if (page === "preferences") {
    return (
      <div className={columnsClass}>
        <Section id="appearance">
          <AppearanceSection />
        </Section>
        <div className="flex min-w-0 flex-col gap-7">
          <Section id="notifications">
            <NotificationsSection />
          </Section>
          <Section id="messages">
            <MessagesSection />
          </Section>
        </div>
      </div>
    );
  }
  return (
    <>
      <Section id="profile">
        <ProfileSection draft={draft} />
      </Section>
      <AccountClaimSection />
    </>
  );
}

function Account({
  profile,
  section,
}: {
  profile: Profile;
  section: SettingsSection;
}) {
  const draft = useProfileDraft(profile);
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-7">
        <PageSections page={menuSection(section)} draft={draft} />
      </div>
      <UnsavedBar
        dirty={draft.dirty}
        saving={draft.saving}
        error={draft.error}
        onReset={draft.reset}
        onSave={() => void draft.save()}
        stays={(next) =>
          next.pathname === "/settings" &&
          settingsPage(next.search) === "account"
        }
      />
    </div>
  );
}

/** "My account", as in the mockup: cards two by two, saved from the bar. */
export function AccountPage({ section }: { section: SettingsSection }) {
  const { t } = useTranslation("common");
  const profile = useMe().data?.user;
  useEffect(() => {
    document.getElementById(section)?.scrollIntoView({ block: "start" });
  }, [section]);
  if (profile === undefined)
    return <p className="text-sm text-ink-3">{t("loading")}</p>;
  return <Account key={profile.id} profile={profile} section={section} />;
}
