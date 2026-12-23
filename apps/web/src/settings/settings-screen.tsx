import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { SettingsFrame, SettingsPane } from "../manage/frame.tsx";
import { useWhere } from "../shell/where.ts";
import { useSpace } from "../space/queries.ts";
import { AccountPage } from "./account-page.tsx";
import { CatPage } from "./cat-page.tsx";
import { OwnGatewayPage } from "./gateway/own-gateway-page.tsx";
import { MachinesPage } from "./machines-page.tsx";
import { McpPage } from "./mcp/mcp-page.tsx";
import { MachineTabs } from "./page-tabs.tsx";
import type { ProviderTab } from "./provider-tabs.ts";
import { ProvidersPage } from "./providers-page.tsx";
import { SensorsPage } from "./sensors-page.tsx";
import { SettingsList } from "./settings-list.tsx";
import { menuKey } from "./settings-menu.ts";
import { meSearchSchema, type SettingsSection } from "./settings-sections.ts";
import { ThisMacPage } from "./this-mac-page.tsx";
import { UpdatesPage } from "./updates-page.tsx";
import { VoicePage } from "./voice-page.tsx";

type PageProps = {
  section: SettingsSection;
  tab: ProviderTab;
  onBack: () => void;
};

/** What one's own space uses, apart from any workspace. */
function OwnSpace({
  section,
  tab,
  onBack,
}: PageProps & { section: "providers" | "sensors" | "mcp" }) {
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
    <SettingsPane title={t(`menu.${section}.name`)} onBack={onBack}>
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
};

function Page(props: PageProps) {
  const { section, onBack } = props;
  const { t } = useTranslation("settings");
  const { workspaceId } = useWhere();
  const navigate = useNavigate();
  if (section === "providers" || section === "sensors" || section === "mcp")
    return <OwnSpace {...props} section={section} />;
  if (section === "gateway") return <OwnGatewayPage />;
  if (section === "chat")
    return (
      <SettingsPane
        title={t("sections.chat")}
        back={t("menu.profile.name")}
        onBack={() =>
          void navigate({
            to: "/settings",
            search: { section: "profile" },
            replace: true,
          })
        }
      >
        <CatPage />
      </SettingsPane>
    );
  const App = appPages[section];
  return (
    <SettingsPane
      title={t(`menu.${menuKey(section, undefined)}.name`)}
      onBack={onBack}
      tabs={
        section === "machines" || section === "mac" ? (
          <MachineTabs workspaceId={workspaceId} tab={section} />
        ) : null
      }
    >
      {App ? <App /> : <AccountPage section={section} />}
    </SettingsPane>
  );
}

/** One's own settings, on the same list as those of the space around. */
export function SettingsScreen() {
  const { t } = useTranslation("settings");
  // A workspace's page is redirected before this screen is drawn.
  const search = useSearch({ from: "/app/settings" });
  const { section, tab = "accounts" } = meSearchSchema.parse(search);
  const { workspaceId } = useWhere();
  const desktop = useDesktop();
  const navigate = useNavigate();
  const current = section ?? "profile";
  return (
    <SettingsFrame
      workspaceId={workspaceId}
      label={t("screen.navLabel")}
      title={t("screen.title")}
      open={section !== undefined}
      list={
        <SettingsList
          workspaceId={workspaceId}
          current={
            section !== undefined || desktop ? menuKey(current, tab) : undefined
          }
        />
      }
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
