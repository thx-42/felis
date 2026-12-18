import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { desktopBridge } from "../desktop/bridge.ts";
import {
  SettingsFrame,
  SettingsPane,
  SubTabs,
  subTabClass,
  TabFace,
  tabClass,
} from "../manage/frame.tsx";
import type { icons } from "../manage/icons.ts";
import { useMe, useProviders } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
import { AccountPage } from "./account-page.tsx";
import { CatPage } from "./cat-page.tsx";
import { OwnGatewayPage } from "./gateway/own-gateway-page.tsx";
import { MachinesPage } from "./machines-page.tsx";
import { useMachineList } from "./machines-queries.ts";
import { McpPage } from "./mcp/mcp-page.tsx";
import { type ProviderTab, providerTabs } from "./provider-tabs.ts";
import { ProvidersPage } from "./providers-page.tsx";
import { SensorsPage } from "./sensors-page.tsx";
import {
  menuSection,
  meSearchSchema,
  type SettingsSection,
  settingsSections,
} from "./settings-sections.ts";
import { ThisMacPage } from "./this-mac-page.tsx";
import { UpdatesPage } from "./updates-page.tsx";
import { VoicePage } from "./voice-page.tsx";

type MenuEntry = (typeof settingsSections)[number];
type MenuIcon = Extract<MenuEntry["id"], keyof typeof icons>;

/** Whether a page of the menu concerns this person, in this window. */
function isShown(
  entry: MenuEntry,
  {
    isAdmin,
    inDesktop,
    ownProviders,
  }: { isAdmin: boolean; inDesktop: boolean; ownProviders: boolean },
): boolean {
  if (entry.id === "providers") return ownProviders;
  if (entry.group === "instance") return isAdmin;
  if (entry.id === "mac") return inDesktop;
  // The instance's version for its administrator, the app's for anyone.
  return entry.id !== "updates" || isAdmin || inDesktop;
}

/** Accounts kept in one's own space, or no workspace yet to put one in. */
function useOwnProviders(): boolean {
  const space = useSpace();
  const me = useMe();
  const own = useProviders(space?.id ?? "", space !== undefined).data ?? [];
  return own.length > 0 || (me.isSuccess && me.data.workspaces.length === 0);
}

/** Who these settings belong to, above the tabs. */
function Head() {
  const { t } = useTranslation("settings");
  const profile = useMe().data?.user;
  if (profile === undefined) return null;
  return (
    <div className="relative flex items-center gap-3 px-2.5 pb-4">
      <span className="grid size-10 flex-none place-items-center overflow-hidden rounded-full bg-raised">
        {profile.avatarUrl === null ? (
          <CatAvatar
            seed={profile.handle}
            kind="human"
            size={34}
            appearance={profile.appearance}
            still
          />
        ) : (
          <img src={profile.avatarUrl} alt="" className="size-full" />
        )}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="eyebrow">{t("screen.title")}</span>
        <strong className="truncate text-[17px] font-semibold tracking-[-0.01em]">
          {profile.displayName}
        </strong>
      </span>
    </div>
  );
}

function ProviderParts({ tab }: { tab: ProviderTab }) {
  const { t } = useTranslation("settings");
  return (
    <SubTabs>
      {providerTabs.map((part) => (
        <Link
          key={part}
          to="/settings"
          search={{ section: "providers", tab: part }}
          replace
          aria-current={part === tab ? "page" : undefined}
          className={subTabClass}
        >
          {t(`providerTabs.${part}`)}
        </Link>
      ))}
    </SubTabs>
  );
}

function Tabs({ page, tab }: { page: SettingsSection; tab: ProviderTab }) {
  const { t } = useTranslation("settings");
  // The instance group is for administrators: hidden while loading or refused.
  const isAdmin = Array.isArray(useMachineList().data);
  // The Mac app sets the bridge; the rest of the app group shows in a browser too.
  const inDesktop = desktopBridge() !== undefined;
  const ownProviders = useOwnProviders() || page === "providers";
  const sections = settingsSections.filter((entry) =>
    isShown(entry, { isAdmin, inDesktop, ownProviders }),
  );
  const groups = [...new Set(sections.map((entry) => entry.group))];
  return groups.map((group) => (
    <div key={group} className="relative flex flex-col gap-0.5 pb-2">
      <h2 className="eyebrow px-2.5 pt-3 pb-1">{t(`groups.${group}`)}</h2>
      {sections
        .filter((entry) => entry.group === group)
        .map((entry) => (
          <div key={entry.id} className="contents">
            <Link
              to="/settings"
              search={{ section: entry.id }}
              // Sections do not stack in history: closing goes back out.
              replace
              aria-current={entry.id === page ? "page" : undefined}
              className={tabClass}
            >
              <TabFace
                icon={entry.id as MenuIcon}
                label={t(`sections.${entry.id}`)}
              />
            </Link>
            {entry.id === "providers" && page === "providers" ? (
              <ProviderParts tab={tab} />
            ) : null}
          </div>
        ))}
    </div>
  ));
}

/** What one's own space uses, apart from any workspace. */
function OwnSpace({
  section,
  tab,
  onBack,
}: {
  section: "providers" | "sensors" | "mcp";
  tab: ProviderTab;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  const space = useSpace();
  if (space === undefined) return null;
  if (section === "providers")
    return (
      <ProvidersPage
        workspaceId={space.id}
        tab={tab}
        personal
        onBack={onBack}
      />
    );
  return (
    <SettingsPane title={t(`sections.${section}`)} onBack={onBack}>
      {section === "mcp" ? (
        <McpPage workspaceId={space.id} />
      ) : (
        <SensorsPage workspaceId={space.id} />
      )}
    </SettingsPane>
  );
}

const appPages: Partial<Record<SettingsSection, () => ReactNode>> = {
  machines: MachinesPage,
  mac: ThisMacPage,
  voice: VoicePage,
  updates: UpdatesPage,
  chat: CatPage,
};

function Page({
  section,
  tab,
  onBack,
}: {
  section: SettingsSection;
  tab: ProviderTab;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  if (section === "providers" || section === "sensors" || section === "mcp")
    return <OwnSpace section={section} tab={tab} onBack={onBack} />;
  if (section === "gateway") return <OwnGatewayPage />;
  const App = appPages[section];
  const title = t(`sections.${App ? section : menuSection(section)}`);
  return (
    <SettingsPane title={title} onBack={onBack}>
      {App ? <App /> : <AccountPage section={section} />}
    </SettingsPane>
  );
}

/** One's own settings, in the same frame as a workspace's: tabs, then the page. */
export function SettingsScreen() {
  const { t } = useTranslation("settings");
  // A workspace's page is redirected before this screen is drawn.
  const search = useSearch({ from: "/app/settings" });
  const { section, tab = "usage" } = meSearchSchema.parse(search);
  const navigate = useNavigate();
  const current = section ?? "profile";
  return (
    <SettingsFrame
      label={t("screen.navLabel")}
      open={section !== undefined}
      head={<Head />}
      tabs={<Tabs page={menuSection(current)} tab={tab} />}
    >
      <Page
        section={current}
        tab={tab}
        onBack={() =>
          void navigate({ to: "/settings", search: {}, replace: true })
        }
      />
    </SettingsFrame>
  );
}
