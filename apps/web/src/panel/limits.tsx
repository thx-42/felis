import type { AccountLimit, LimitWindow } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { hourOf } from "./clock.ts";
import { useLimits } from "./queries.ts";

const closedKey = "felis.panel.limits-closed";
const soonMs = 24 * 3_600_000;

/** "15:00" within a day, else "lun. 21". */
function resetOf(iso: string): string {
  if (new Date(iso).getTime() - Date.now() < soonMs) return hourOf(iso);
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: "short",
    day: "numeric",
  }).format(new Date(iso));
}

function money({ amount, currency }: NonNullable<AccountLimit["balance"]>) {
  return new Intl.NumberFormat(currentLocale(), {
    style: "currency",
    currency,
  }).format(amount);
}

const level = (percent: number) =>
  percent >= 90 ? "panel-full" : percent >= 70 ? "panel-high" : "";

function Window({ window }: { window: LimitWindow }) {
  const { t } = useTranslation("panel");
  const label = t(`period.${window.period}`);
  return (
    <div className="panel-window">
      <span>{label}</span>
      {/* The figure beside it says the same: the bar is for the eye. */}
      <span className={`bar ${level(window.usedPercent)}`} aria-hidden="true">
        <i style={{ width: `${window.usedPercent}%` }} />
      </span>
      <b>{window.usedPercent} %</b>
      <span>{window.resetsAt ? resetOf(window.resetsAt) : ""}</span>
    </div>
  );
}

/** What stands beside the account's name. */
function Figure({ account }: { account: AccountLimit }) {
  const { t } = useTranslation("panel");
  if (account.unavailable) return t("limitsUnavailable");
  if (account.balance) return t("left", { amount: money(account.balance) });
  const tokens = new Intl.NumberFormat(currentLocale(), {
    notation: "compact",
  }).format(account.tokens);
  return t("tokens", { tokens });
}

function Account({ account }: { account: AccountLimit }) {
  const { brand, label } = providerBrand(account.preset);
  return (
    <div className="panel-account">
      <div className="panel-account-name">
        {brand ? <BrandLogo brand={brand} /> : null}
        <b>{brand ? label : account.name}</b>
        <span className="panel-figure">
          <Figure account={account} />
        </span>
      </div>
      {account.windows.map((window) => (
        <Window
          key={`${window.period}:${window.resetsAt ?? ""}`}
          window={window}
        />
      ))}
    </div>
  );
}

/** What is left of each account: subscriptions, API keys and felis's own caps. */
export function Limits() {
  const { t } = useTranslation("panel");
  const accounts = useLimits().data?.accounts ?? [];
  const [closed, setClosed] = useState(
    () => localStorage.getItem(closedKey) === "true",
  );
  if (accounts.length === 0) return null;
  const toggle = () => {
    localStorage.setItem(closedKey, String(!closed));
    setClosed(!closed);
  };
  return (
    <section>
      <h2 className="panel-heading">
        <button type="button" aria-expanded={!closed} onClick={toggle}>
          {t("limits")} {closed ? "▸" : "▾"}
        </button>
      </h2>
      {closed
        ? null
        : accounts.map((account) => (
            <Account key={account.id} account={account} />
          ))}
    </section>
  );
}
