import type { SubscriptionStatus } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { MenuEntry } from "../app-views/menu.tsx";
import { i18n } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import type { AccountDialogProps } from "./account-dialog.tsx";
import {
  AccountAside,
  AccountDialogFrame,
  DangerButton,
  LimitsSection,
  monthTokensText,
} from "./account-dialog-parts.tsx";
import { type MonthFigures, providerHeading } from "./account-model.ts";
import { errorText } from "./errors.ts";
import { MoreMenu, planLabel } from "./provider-row-parts.tsx";
import type { ProviderRow as RowData } from "./provider-rows.ts";
import { PendingLogin } from "./subscription-connection.tsx";
import {
  useLogoutChatgpt,
  useRemoveProvider,
  useRestartChatgptLogin,
  useSubscriptionStatus,
} from "./subscription-queries.ts";

function stateOf(preset: string, data: SubscriptionStatus | undefined) {
  const statusLabel =
    data?.state === "connected"
      ? planLabel(preset, data.plan)
      : data?.state === "pending"
        ? i18n.t("settings:providerCard.pending")
        : data?.state === "error"
          ? i18n.t("settings:providerCard.error")
          : i18n.t("settings:providerCard.disconnected");
  return {
    statusLabel,
    dotTone:
      data?.state === "connected"
        ? ""
        : data?.state === "error"
          ? "err"
          : "off",
    quotas:
      data?.state === "connected" && data.quotas !== null
        ? [data.quotas.primary, data.quotas.secondary]
        : [],
    email: data?.state === "connected" ? data.email : null,
  };
}

function SubscriptionAside({
  row,
  month,
  view,
}: {
  row: RowData;
  month: MonthFigures;
  view: ReturnType<typeof stateOf>;
}) {
  return (
    <AccountAside
      provider={row.provider}
      kindLabel={i18n.t("settings:providerCard.subscription")}
      statusLabel={view.statusLabel}
      dotTone={view.dotTone}
      tokens={monthTokensText(row, month)}
      cost={month.cost}
      paidPrice={row.usage?.monthlyPrice ?? null}
      quotas={view.quotas}
      note={view.email}
    />
  );
}

function useRemoveConnection(
  workspaceId: string,
  providerId: string,
  label: string,
  onClose: () => void,
) {
  const { t } = useTranslation("settings");
  const remove = useRemoveProvider(workspaceId, providerId);
  const [failure, setFailure] = useState<unknown>();
  const removeConnection = () => {
    const question = t("providerCard.removeConfirm", {
      name: label,
      what: t("providerCard.removeWhatConnection"),
    });
    if (window.confirm(question))
      void remove
        .mutateAsync()
        .then(onClose)
        .catch((error: unknown) => setFailure(error));
  };
  return { removeConnection, failure };
}

function useConnectionActions(workspaceId: string, providerId: string) {
  const restart = useRestartChatgptLogin(workspaceId, providerId);
  const logout = useLogoutChatgpt(workspaceId, providerId);
  const signOut = () => {
    if (window.confirm(i18n.t("settings:providerCard.logoutConfirm")))
      logout.mutate();
  };
  return { restart, logout, signOut };
}

function subscriptionEntries(
  chatgpt: boolean,
  data: SubscriptionStatus | undefined,
  refresh: () => void,
  signOut: () => void,
  removeConnection: () => void,
): MenuEntry[] {
  return [
    {
      label: i18n.t("settings:providerCard.refresh"),
      onSelect: refresh,
    },
    ...(chatgpt && data?.state === "connected"
      ? [{ label: i18n.t("settings:providerCard.logout"), onSelect: signOut }]
      : []),
    {
      label: i18n.t("settings:providerCard.delete"),
      danger: true,
      onSelect: removeConnection,
    },
  ];
}

function SubscriptionMain({
  workspaceId,
  row,
  canEdit,
  data,
  failure,
  onClose,
}: {
  workspaceId: string;
  row: AccountDialogProps["row"];
  canEdit: boolean;
  data: SubscriptionStatus | undefined;
  failure: unknown;
  onClose: () => void;
}) {
  return (
    <>
      {data?.state === "pending" ? (
        <PendingLogin login={data.login} />
      ) : data?.state === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {data.message}
        </p>
      ) : null}
      {failure === undefined || failure === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {errorText(failure)}
        </p>
      )}
      <LimitsSection
        workspaceId={workspaceId}
        usage={row.usage}
        subscription
        canEdit={canEdit}
        onDone={onClose}
      />
    </>
  );
}

function SubscriptionFooter({
  chatgpt,
  data,
  label,
  entries,
  restartPending,
  onSignOut,
  onRemove,
  onRestart,
  onRefresh,
}: {
  chatgpt: boolean;
  data: SubscriptionStatus | undefined;
  label: string;
  entries: MenuEntry[];
  restartPending: boolean;
  onSignOut: () => void;
  onRemove: () => void;
  onRestart: () => void;
  onRefresh: () => void;
}) {
  const { t } = useTranslation("settings");
  const connected = data?.state === "connected";
  const broken = data?.state === "error" || data?.state === "disconnected";
  return (
    <>
      {chatgpt && connected ? (
        <DangerButton label={t("providerCard.logout")} onClick={onSignOut} />
      ) : (
        <DangerButton label={t("providerCard.delete")} onClick={onRemove} />
      )}
      <span className="flex-1" />
      {chatgpt && broken ? (
        <Button size="sm" disabled={restartPending} onClick={onRestart}>
          {t("providerCard.connect")}
        </Button>
      ) : null}
      <Button size="sm" onClick={onRefresh}>
        {t("providerCard.refresh")}
      </Button>
      <MoreMenu name={label} entries={entries} />
    </>
  );
}

export function SubscriptionDialog({
  workspaceId,
  row,
  canEdit,
  month,
  onClose,
}: AccountDialogProps) {
  const { provider } = row;
  const { label } = providerHeading(provider.preset, provider.name);
  const status = useSubscriptionStatus(provider.id);
  const { restart, logout, signOut } = useConnectionActions(
    workspaceId,
    provider.id,
  );
  const { removeConnection, failure } = useRemoveConnection(
    workspaceId,
    provider.id,
    label,
    onClose,
  );
  const chatgpt = provider.preset === "chatgpt";
  const data = status.data;
  const shownFailure = status.error ?? restart.error ?? logout.error ?? failure;
  const view = stateOf(provider.preset, data);
  const refresh = () => void status.refetch();
  const entries = subscriptionEntries(
    chatgpt,
    data,
    refresh,
    signOut,
    removeConnection,
  );
  return (
    <AccountDialogFrame
      title={label}
      onClose={onClose}
      aside={<SubscriptionAside row={row} month={month} view={view} />}
      main={
        <SubscriptionMain
          workspaceId={workspaceId}
          row={row}
          canEdit={canEdit}
          data={data}
          failure={shownFailure}
          onClose={onClose}
        />
      }
      footer={
        <SubscriptionFooter
          chatgpt={chatgpt}
          data={data}
          label={label}
          entries={entries}
          restartPending={restart.isPending}
          onSignOut={signOut}
          onRemove={removeConnection}
          onRestart={() => restart.mutate()}
          onRefresh={refresh}
        />
      }
    />
  );
}
