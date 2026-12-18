import { useTranslation } from "react-i18next";
import { SettingsPane } from "../manage/frame.tsx";
import { AccountsPage } from "./accounts-page.tsx";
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
  return (
    <SettingsPane title={t(`providerTabs.${tab}`)} onBack={onBack}>
      {tab === "accounts" ? (
        <AccountsPage workspaceId={workspaceId} />
      ) : tab === "machines" ? (
        <VmAccountsSection workspaceId={workspaceId} />
      ) : (
        <WebSearchSection workspaceId={workspaceId} />
      )}
    </SettingsPane>
  );
}
