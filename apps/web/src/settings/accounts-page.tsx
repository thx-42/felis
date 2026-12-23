import type { Provider, UsageReport } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Box } from "../kit/bits.tsx";
import { icons } from "../manage/icons.ts";
import { useProviders } from "../onboarding/queries.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { AccountCard } from "./account-card.tsx";
import { AccountDialog } from "./account-dialog.tsx";
import {
  AccountColors,
  accountColors,
  type MonthFigures,
} from "./account-model.ts";
import { AddProvider, type AddProviderKind } from "./add-provider.tsx";
import { errorText } from "./errors.ts";
import {
  AddTile,
  Badge,
  cardGrid,
  EmptyState,
  GroupHead,
  ProviderBadge,
} from "./kit.tsx";
import { LentAccounts } from "./lent-accounts.tsx";
import { monthTokens } from "./limits-model.ts";
import { useProviderUsage } from "./limits-queries.ts";
import { providerRows } from "./provider-rows.ts";
import { RelaySection } from "./relay-section.tsx";
import { useUsageReport } from "./usage/queries.ts";

const keyIcon =
  "M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4";

function AddFace({ kind }: { kind: AddProviderKind }) {
  if (kind === "key")
    return (
      <Badge>
        <LineIcon d={keyIcon} />
      </Badge>
    );
  return <ProviderBadge preset={kind} />;
}

function monthOf(
  report: UsageReport | undefined,
  providerId: string,
  fallback: number | null,
): MonthFigures {
  const one = report?.providers.find(
    (entry) => entry.providerId === providerId,
  );
  return {
    tokens: one ? one.tokens : fallback,
    cost: one?.cost ?? null,
  };
}

function AddAccounts({
  workspaceId,
  list,
}: {
  workspaceId: string;
  list: Provider[];
}) {
  const { t } = useTranslation("settings");
  const [adding, setAdding] = useState<AddProviderKind | null>(null);
  const has = (preset: string) => list.some((entry) => entry.preset === preset);
  const kinds: AddProviderKind[] = [
    "key",
    ...(["chatgpt", "claude", "opencode-free"] as const).filter(
      (kind) => !has(kind),
    ),
  ];
  return (
    <>
      <Box title={t("accounts.add")}>
        {kinds.map((kind, index) => (
          <AddTile
            key={kind}
            face={<AddFace kind={kind} />}
            title={t(`addProvider.kinds.${kind}.title`)}
            hint={t(`addProvider.kinds.${kind}.hint`)}
            onAdd={() => setAdding(kind)}
            glow={index === 0 ? "providers" : undefined}
          />
        ))}
      </Box>
      <p className="m-hint2">{t("accounts.addHint")}</p>
      {adding === null ? null : (
        <AddProvider
          key={adding}
          workspaceId={workspaceId}
          providers={list}
          initialKind={adding}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}

/** The model accounts of a space: keys, subscriptions, and those lent by members. */
export function AccountsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const providers = useProviders(workspaceId);
  const usage = useProviderUsage(workspaceId).data;
  const report = useUsageReport(workspaceId, "month").data;
  const [openId, setOpenId] = useState<string | null>(null);
  const list = (providers.data ?? []).filter((entry) => !entry.lent);
  const rows = providerRows(list, usage, currentLocale());
  const open = rows.find((row) => row.provider.id === openId) ?? null;
  const fallback = (row: (typeof rows)[number]) =>
    row.usage === null ? null : monthTokens(row.usage);
  const colors = accountColors(providers.data ?? []);
  return (
    <AccountColors value={colors}>
      <section>
        <GroupHead title={t("accounts.connected")} meta={list.length} />
        {providers.isError ? (
          <p role="alert" className="m-err">
            {errorText(providers.error)}
          </p>
        ) : null}
        {providers.isSuccess && providers.data.length === 0 ? (
          <EmptyState icon={icons.providers} text={t("providersPage.empty")} />
        ) : null}
        {list.length === 0 ? null : (
          <div className={cardGrid}>
            {rows.map((row) => (
              <AccountCard
                key={row.provider.id}
                workspaceId={workspaceId}
                row={row}
                month={monthOf(report, row.provider.id, fallback(row))}
                onOpen={() => setOpenId(row.provider.id)}
              />
            ))}
          </div>
        )}
      </section>
      <RelaySection
        workspaceId={workspaceId}
        providers={providers.data ?? []}
      />
      <AddAccounts workspaceId={workspaceId} list={list} />
      <LentAccounts workspaceId={workspaceId} />
      {open === null ? null : (
        <AccountDialog
          workspaceId={workspaceId}
          row={open}
          canEdit={usage?.canEdit ?? false}
          month={monthOf(report, open.provider.id, fallback(open))}
          onClose={() => setOpenId(null)}
        />
      )}
    </AccountColors>
  );
}
