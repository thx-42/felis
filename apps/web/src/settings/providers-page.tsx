import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { useMe, useProviders } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";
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

function WorkspaceProviders({
  workspaceId,
  name,
  titled,
}: {
  workspaceId: string;
  name: string;
  titled: boolean;
}) {
  const { t } = useTranslation("settings");
  const providers = useProviders(workspaceId);
  const usage = useProviderUsage(workspaceId).data;
  const [adding, setAdding] = useState(false);
  // Accounts lent by people show apart, under the workspace's own.
  const list = (providers.data ?? []).filter((entry) => !entry.lent);
  return (
    <Section
      title={
        titled
          ? t("providersPage.titleNamed", { name })
          : t("providersPage.title")
      }
      action={
        <Button size="sm" onClick={() => setAdding(true)}>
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

/** The mockup's "Providers" page: a table of the providers, per workspace. */
export function ProvidersPage() {
  const me = useMe();
  const shared = me.data?.workspaces ?? [];
  const space = useSpace();
  const own = useProviders(space?.id ?? "", space !== undefined).data ?? [];
  const workspaces =
    space && me.isSuccess && (shared.length === 0 || own.length > 0)
      ? [...shared, space]
      : shared;
  return (
    <div className="flex flex-col gap-7">
      {me.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(me.error)}
        </p>
      ) : null}
      {workspaces.map((workspace) => (
        <WorkspaceProviders
          key={workspace.id}
          workspaceId={workspace.id}
          name={workspace.name}
          titled={workspaces.length > 1}
        />
      ))}
      {workspaces.map((workspace) => (
        <VmAccountsSection
          key={workspace.id}
          workspaceId={workspace.id}
          name={workspace.name}
          titled={workspaces.length > 1}
        />
      ))}
    </div>
  );
}
