import type { Provider } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import {
  type MonthFigures,
  providerHeading,
  useAccountColor,
} from "./account-model.ts";
import { CardFoot, CardTop, Gauge, ProviderBadge, SetCard } from "./kit.tsx";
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

/** A card that opens its account while keeping its own action buttons usable. */
function ClickableCard({
  color,
  title,
  onOpen,
  children,
}: {
  color: string;
  title: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <SetCard
      tint={color}
      className="cursor-pointer hover:border-line-2 hover:bg-hover"
    >
      <button
        type="button"
        aria-label={title}
        onClick={onOpen}
        className="absolute inset-0 z-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      />
      <div className="contents pointer-events-none">{children}</div>
    </SetCard>
  );
}

function Top({ provider, subtitle }: { provider: Provider; subtitle: string }) {
  const { label, custom } = providerHeading(provider.preset, provider.name);
  const color = useAccountColor(provider);
  return (
    <CardTop
      face={<ProviderBadge preset={provider.preset} color={color} />}
      title={
        custom === null ? (
          label
        ) : (
          <>
            {label}
            <span className="t3 ml-2 text-xs font-normal">{custom}</span>
          </>
        )
      }
      subtitle={subtitle}
    />
  );
}

function SubscriptionCard({ workspaceId, row, month, onOpen }: CardProps) {
  const { t } = useTranslation("settings");
  const { provider } = row;
  const status = useSubscriptionStatus(provider.id);
  const restart = useRestartChatgptLogin(workspaceId, provider.id);
  const data = status.data;
  const chatgpt = provider.preset === "chatgpt";
  const color = useAccountColor(provider);
  const { label } = providerHeading(provider.preset, provider.name);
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
  const tone =
    data?.state === "connected" ? "" : data?.state === "error" ? "err" : "off";
  const stateText =
    error ??
    (data?.state === "connected" ? t("providerCard.connected") : subtitle);
  const canConnect =
    chatgpt && (data?.state === "error" || data?.state === "disconnected");
  return (
    <ClickableCard color={color} title={label} onOpen={onOpen}>
      <Top provider={provider} subtitle={subtitle} />
      {data?.state === "pending" ? (
        // The code must show at once: it is what one types on ChatGPT's page.
        <div className="pointer-events-auto relative z-10">
          <PendingLogin login={data.login} />
        </div>
      ) : null}
      {quotas === null ? null : (
        <div className="relative flex flex-col gap-3">
          {[quotas.primary, quotas.secondary].map((window) =>
            window === null ? null : (
              <QuotaBar key={window.windowMinutes ?? 0} window={window} />
            ),
          )}
        </div>
      )}
      <CardFoot>
        <i className={cn("dot", tone)} />
        <span className="min-w-0 flex-1 truncate" title={stateText}>
          {stateText}
        </span>
        {month.cost === null ? null : (
          <span className="num text-[12px] whitespace-nowrap">
            {t("providerCard.apiValue", { value: moneyText(month.cost) })}
          </span>
        )}
        {canConnect ? (
          <Button
            size="sm"
            variant="ghost"
            className="pointer-events-auto relative z-10 flex-none"
            disabled={restart.isPending}
            onClick={() => restart.mutate()}
          >
            {t("providerCard.connect")}
          </Button>
        ) : null}
      </CardFoot>
    </ClickableCard>
  );
}

function KeyCard({ row, month, onOpen }: CardProps) {
  const { t } = useTranslation("settings");
  const { provider, figures } = row;
  const color = useAccountColor(provider);
  const { label } = providerHeading(provider.preset, provider.name);
  const windows = useServiceWindows(provider);
  const hint =
    figures === null
      ? undefined
      : figures.cap === null
        ? t("providerCard.noCap")
        : t("providerCard.capHint", { value: figures.cap });
  return (
    <ClickableCard color={color} title={label} onOpen={onOpen}>
      <Top provider={provider} subtitle={t("providerCard.apiKey")} />
      {windows !== null && windows.length > 0 ? (
        <ServiceLimits windows={windows} />
      ) : (
        <div className="relative flex flex-col gap-3">
          <Gauge
            label={t("providerCard.thisMonth")}
            hint={hint}
            figure={figures?.tokens ?? "—"}
            ratio={(figures?.percent ?? 0) / 100}
            color={color}
          />
        </div>
      )}
      <CardFoot>
        <i className="dot" />
        <span className="truncate">{t("providerCard.connected")}</span>
        {month.cost === null ? null : (
          <span className="num ml-auto text-[12px] whitespace-nowrap">
            {t("providerCard.apiValue", { value: moneyText(month.cost) })}
          </span>
        )}
      </CardFoot>
    </ClickableCard>
  );
}

export function AccountCard(props: CardProps) {
  return props.row.provider.preset === "chatgpt" ||
    props.row.provider.preset === "claude" ? (
    <SubscriptionCard {...props} />
  ) : (
    <KeyCard {...props} />
  );
}
