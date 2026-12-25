import { useTranslation } from "react-i18next";
import { InterfacesSettings } from "../interfaces/interfaces-settings.tsx";
import { SettingsPane } from "../manage/frame.tsx";
import { AccountsPage } from "./accounts-page.tsx";
import { LimitsPage } from "./limits-page.tsx";
import { ModelsPage } from "./models-page.tsx";
import { ProviderTabs } from "./page-tabs.tsx";
import type { ProviderTab } from "./provider-tabs.ts";
import { UsagePage } from "./usage/usage-page.tsx";
import { VmAccountsSection } from "./vm-accounts-section.tsx";
import { WebSearchSection } from "./web-search-section.tsx";

/** One part of the providers' page: what they use, the accounts, machines, web search. */
export function ProvidersPage({
  workspaceId,
  tab,
  personal = false,
  onBack,
}: {
  workspaceId: string;
  tab: ProviderTab;
  /** One's own space: no one else to rank. */
  personal?: boolean;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  if (tab === "usage")
    return (
      <UsagePage
        workspaceId={workspaceId}
        personal={personal}
        onBack={onBack}
      />
    );
  if (tab === "limits")
    return <LimitsPage workspaceId={workspaceId} onBack={onBack} />;
  if (tab === "interfaces")
    return <InterfacesSettings workspaceId={workspaceId} onBack={onBack} />;
  return (
    <SettingsPane
      title={t("menu.providers.name")}
      onBack={onBack}
      tabs={
        <ProviderTabs workspaceId={workspaceId} personal={personal} tab={tab} />
      }
    >
      {tab === "accounts" ? (
        <AccountsPage workspaceId={workspaceId} />
      ) : tab === "models" ? (
        <ModelsPage workspaceId={workspaceId} />
      ) : tab === "machines" ? (
        <VmAccountsSection workspaceId={workspaceId} />
      ) : (
        <WebSearchSection workspaceId={workspaceId} />
      )}
    </SettingsPane>
  );
}
