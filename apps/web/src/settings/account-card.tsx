import type { Provider } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Fold } from "../kit/fold.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { Button } from "../ui/button.tsx";
import { type MonthFigures, providerHeading } from "./account-model.ts";
import { Gauge, ProviderBadge } from "./kit.tsx";
import { planLabel } from "./provider-row-parts.tsx";
import type { ProviderRow as RowData } from "./provider-rows.ts";
import { QuotaBar } from "./quota-bar.tsx";
import { ServiceLimits, useServiceWindows } from "./service-limits.tsx";
import { PendingLogin } from "./subscription-connection.tsx";
import {
  useRestartChatgptLogin,
  useSubscriptionStatus,
} from "./subscription-queries.ts";
import { moneyText } from "./usage/format.ts";

type CardProps = {
  workspaceId: string;
  row: RowData;
  month: MonthFigures;
  onOpen: () => void;
};

type Tone = "ok" | "err" | "off";

/** An account as a line: its state at the right, its limits underneath. */
function AccountLine({
  provider,
  subtitle,
  state,
  tone = "ok",
  month,
  onOpen,
  startOpen,
  action,
  children,
}: {
  provider: Provider;
  subtitle: string;
  state: string;
  tone?: Tone;
  month: MonthFigures;
  onOpen: () => void;
  startOpen?: boolean;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation("settings");
  const { label, custom } = providerHeading(provider.preset, provider.name);
  return (
    <Fold
      lead={<ProviderBadge preset={provider.preset} />}
      title={custom === null ? label : `${label} · ${custom}`}
      text={subtitle}
      aside={
        <Pill tone={tone === "ok" ? "good" : tone === "err" ? "ask" : "plain"}>
          {state}
        </Pill>
      }
      startOpen={startOpen ?? false}
    >
      {children}
      <div className="m-flx mt-[13px]">
        <span className="t3 m-gr">
          {month.cost === null
            ? null
            : t("providerCard.apiValue", { value: moneyText(month.cost) })}
        </span>
        {action}
        <Button size="sm" onClick={onOpen}>
          {t("providerCard.manage")}
        </Button>
      </div>
    </Fold>
  );
}

function SubscriptionCard({ workspaceId, row, month, onOpen }: CardProps) {
  const { t } = useTranslation("settings");
  const { provider } = row;
  const status = useSubscriptionStatus(provider.id);
  const restart = useRestartChatgptLogin(workspaceId, provider.id);
  const data = status.data;
  const chatgpt = provider.preset === "chatgpt";
  const subtitle =
    data?.state === "connected"
      ? data.email
        ? t("providerCard.statusEmail", {
            status: planLabel(provider.preset, data.plan),
            email: data.email,
          })
        : planLabel(provider.preset, data.plan)
      : data?.state === "pending"
        ? t("providerCard.pending")
        : data?.state === "error"
          ? t("providerCard.error")
          : t("providerCard.disconnected");
  const quotas = data?.state === "connected" ? data.quotas : null;
  const error = data?.state === "error" ? data.message : null;
  const canConnect =
    chatgpt && (data?.state === "error" || data?.state === "disconnected");
  const state = data?.state;
  return (
    <AccountLine
      // A sign-in that starts must show its code at once.
      key={state === "pending" ? "pending" : "line"}
      startOpen={state === "pending" || state === "error"}
      provider={provider}
      subtitle={
        data?.state === "connected" ? subtitle : t("providerCard.subscription")
      }
      state={state === "connected" ? t("providerCard.connected") : subtitle}
      tone={state === "connected" ? "ok" : state === "error" ? "err" : "off"}
      month={month}
      onOpen={onOpen}
      action={
        canConnect ? (
          <Button
            size="sm"
            disabled={restart.isPending}
            onClick={() => restart.mutate()}
          >
            {t("providerCard.connect")}
          </Button>
        ) : null
      }
    >
      {data?.state === "pending" ? <PendingLogin login={data.login} /> : null}
      {error === null ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
      {[quotas?.primary, quotas?.secondary].map((window) =>
        window ? (
          <QuotaBar key={window.windowMinutes ?? 0} window={window} />
        ) : null,
      )}
    </AccountLine>
  );
}

function KeyCard({ row, month, onOpen }: CardProps) {
  const { t } = useTranslation("settings");
  const { provider, figures } = row;
  const windows = useServiceWindows(provider);
  const hint =
    figures === null
      ? undefined
      : figures.cap === null
        ? t("providerCard.noCap")
        : t("providerCard.capHint", { value: figures.cap });
  return (
    <AccountLine
      provider={provider}
      subtitle={t("providerCard.apiKey")}
      state={t("providerCard.connected")}
      month={month}
      onOpen={onOpen}
    >
      {windows !== null && windows.length > 0 ? (
        <ServiceLimits windows={windows} />
      ) : (
        <Gauge
          label={t("providerCard.thisMonth")}
          hint={hint}
          figure={figures?.tokens ?? "—"}
          ratio={(figures?.percent ?? 0) / 100}
        />
      )}
    </AccountLine>
  );
}

export function AccountCard(props: CardProps) {
  return providerBrand(props.row.provider.preset).subscription ? (
    <SubscriptionCard {...props} />
  ) : (
    <KeyCard {...props} />
  );
}
