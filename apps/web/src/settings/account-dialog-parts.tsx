import type { Provider, ProviderUsage } from "@felis/shared";
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import {
  type MonthFigures,
  providerHeading,
  useAccountColor,
} from "./account-model.ts";
import { GroupHead, ProviderBadge } from "./kit.tsx";
import { monthTokens } from "./limits-model.ts";
import type { ProviderRow as RowData } from "./provider-rows.ts";
import { ProviderLimitsForm } from "./provider-usage.tsx";
import { QuotaBar } from "./quota-bar.tsx";
import type { NamedWindow } from "./service-limits.tsx";
import { moneyText, tokensText } from "./usage/format.ts";

/** A modal window with an account panel on the left and its actions on the right. */
export function AccountDialogFrame({
  title,
  onClose,
  aside,
  main,
  footer,
}: {
  title: string;
  onClose: () => void;
  aside: ReactNode;
  main: ReactNode;
  footer: ReactNode;
}) {
  const { t } = useTranslation("settings");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={(event) => event.target === event.currentTarget && onClose()}
      className="pop relative m-auto max-h-[92dvh] w-[min(94vw,900px)] overflow-y-auto rounded-xl p-0 text-ink backdrop:bg-bg/70 backdrop:backdrop-blur-[2px] md:overflow-hidden"
    >
      <div className="grid grid-cols-1 md:max-h-[92dvh] md:grid-cols-[270px_minmax(0,1fr)]">
        {aside}
        <div className="flex min-h-0 min-w-0 flex-col md:overflow-y-auto">
          <div className="flex items-center gap-2.5 px-6 pt-5">
            <h2 className="h2 min-w-0 truncate">{title}</h2>
            <span className="flex-1" />
            <button
              type="button"
              className="icon-btn"
              aria-label={t("providerCard.close")}
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
          <div className="flex flex-1 flex-col gap-5 px-6 py-5">{main}</div>
          <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 border-line border-t bg-panel px-5 py-4">
            {footer}
          </footer>
        </div>
      </div>
    </dialog>
  );
}

/** The left panel of an account: what it is, its state and its month. */
export function AccountAside({
  provider,
  kindLabel,
  statusLabel,
  dotTone,
  tokens,
  cost,
  paidPrice,
  quotas,
  note,
}: {
  provider: Provider;
  kindLabel: string;
  statusLabel: string;
  dotTone: string;
  tokens: string;
  cost: number | null;
  paidPrice: number | null;
  quotas: readonly (NamedWindow | null)[];
  note: string | null;
}) {
  const { t } = useTranslation("settings");
  const color = useAccountColor(provider);
  const { label, custom } = providerHeading(provider.preset, provider.name);
  const valueLine =
    cost !== null
      ? paidPrice !== null
        ? t("providerCard.apiValuePaid", {
            value: moneyText(cost),
            price: moneyText(paidPrice),
          })
        : t("providerCard.apiValue", { value: moneyText(cost) })
      : paidPrice !== null
        ? t("providerCard.paidOnly", { price: moneyText(paidPrice) })
        : null;
  return (
    <aside className="relative flex flex-col gap-[18px] overflow-hidden border-line border-b bg-bg p-6 md:border-r md:border-b-0">
      <span
        aria-hidden="true"
        className="fade fade-corner pointer-events-none opacity-25"
        style={{ "--fade": color } as CSSProperties}
      />
      <div className="relative flex items-center gap-3">
        <ProviderBadge preset={provider.preset} color={color} size={44} />
        <span className="flex min-w-0 flex-col">
          <span className="eyebrow">{kindLabel}</span>
          <b className="truncate text-[17px] font-semibold">{label}</b>
          {custom === null ? null : (
            <span className="t3 truncate text-xs">{custom}</span>
          )}
        </span>
      </div>
      <span className="chip relative self-start">
        <i className={cn("dot", dotTone)} />
        {statusLabel}
      </span>
      <div className="relative flex flex-col gap-1">
        <span className="eyebrow">{t("providerCard.thisMonth")}</span>
        <span className="text-[36px] leading-none font-semibold tracking-[-0.03em]">
          {tokens}
        </span>
        {valueLine === null ? null : (
          <span className="t3 text-[13px]">{valueLine}</span>
        )}
      </div>
      {quotas.some((window) => window !== null) ? (
        <div className="relative flex flex-col gap-3">
          {quotas.map((window) =>
            window === null ? null : (
              <QuotaBar
                key={window.label ?? window.windowMinutes ?? 0}
                window={window}
                label={window.label}
              />
            ),
          )}
        </div>
      ) : null}
      {note === null ? null : (
        <span className="t3 mono relative mt-auto text-xs break-all">
          {note}
        </span>
      )}
    </aside>
  );
}

/** The limits editor of an account, or why it cannot be changed here. */
export function LimitsSection({
  workspaceId,
  usage,
  subscription,
  canEdit,
  onDone,
}: {
  workspaceId: string;
  usage: ProviderUsage | null;
  subscription: boolean;
  canEdit: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <section className="flex flex-col gap-3">
      <GroupHead
        title={t("providerCard.limits")}
        meta={t(
          subscription
            ? "providerCard.limitsSubscriptionHint"
            : "providerCard.limitsKeyHint",
        )}
      />
      {canEdit && usage !== null ? (
        <ProviderLimitsForm
          workspaceId={workspaceId}
          usage={usage}
          subscription={subscription}
          onDone={onDone}
        />
      ) : (
        <p className="t3 text-sm">
          {usage === null
            ? t("providerCard.noUsage")
            : t("providerCard.readOnly")}
        </p>
      )}
    </section>
  );
}

export function DangerButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <Button variant="ghost" size="sm" className="text-danger" onClick={onClick}>
      {label}
    </Button>
  );
}

export function monthTokensText(row: RowData, month: MonthFigures): string {
  if (month.tokens !== null) return tokensText(month.tokens);
  if (row.usage !== null) return tokensText(monthTokens(row.usage));
  return "—";
}
