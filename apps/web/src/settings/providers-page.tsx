import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { useProviders } from "../onboarding/queries.ts";
import { Button } from "../ui/button.tsx";
import { AddProvider } from "./add-provider.tsx";
import { errorText } from "./errors.ts";
import { LentAccounts } from "./lent-accounts.tsx";
import { useProviderUsage } from "./limits-queries.ts";
import { ProviderRow } from "./provider-row.tsx";
import { providerGrid } from "./provider-row-parts.tsx";
import { providerRows } from "./provider-rows.ts";
import { Section } from "./section.tsx";
import { VmAccountsSection } from "./vm-accounts-section.tsx";
import { WebSearchSection } from "./web-search-section.tsx";

function ModelProviders({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const providers = useProviders(workspaceId);
  const usage = useProviderUsage(workspaceId).data;
  const [adding, setAdding] = useState(false);
  // Accounts lent by people show apart, under the workspace's own.
  const list = (providers.data ?? []).filter((entry) => !entry.lent);
  return (
    <Section
      title={t("providersPage.models")}
      action={
        <Button size="sm" data-glow="providers" onClick={() => setAdding(true)}>
          {t("providersPage.add")}
        </Button>
      }
    >
      {adding ? (
        <AddProvider
          workspaceId={workspaceId}
          providers={list}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {providers.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(providers.error)}
        </p>
      ) : null}
      {providers.isSuccess && providers.data.length === 0 ? (
        <p className="t3 text-sm">{t("providersPage.empty")}</p>
      ) : null}
      {list.length === 0 ? null : (
        <div className="card px-1 pt-2 pb-2.5">
          <div
            className={cn(
              providerGrid,
              "mx-1 min-h-[34px] text-xs font-medium text-ink-3",
            )}
          >
            <span />
            <span>{t("providersPage.cap")}</span>
            <span>{t("providersPage.usage")}</span>
            <span />
          </div>
          {providerRows(list, usage, currentLocale()).map((row) => (
            <ProviderRow
              key={row.provider.id}
              workspaceId={workspaceId}
              row={row}
              canEdit={usage?.canEdit ?? false}
            />
          ))}
        </div>
      )}
      <LentAccounts workspaceId={workspaceId} />
    </Section>
  );
}

/** The models' providers, the accounts that bring machines, then web search. */
export function ProvidersPage({ workspaceId }: { workspaceId: string }) {
  return (
    <div className="flex max-w-[760px] flex-col gap-7">
      <ModelProviders workspaceId={workspaceId} />
      <VmAccountsSection workspaceId={workspaceId} />
      <WebSearchSection workspaceId={workspaceId} />
    </div>
  );
}
