import type { DossierReport } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { DossierEventRow } from "./dossier-event.tsx";
import { formatMoney } from "./dossier-format.ts";

type Dossier = DossierReport["dossiers"][number];

function BalanceLine({
  balance,
  language,
}: {
  balance: Dossier["balances"][number];
  language: string;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="card flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm">
      <strong className="num w-10">{balance.currency}</strong>
      <span className="t3 text-xs">
        {t("library.dossiers.balances.invoiced")}{" "}
        <span className="num text-ink">
          {formatMoney(balance.invoiced, balance.currency, language)}
        </span>
      </span>
      <span className="t3 text-xs">
        {t("library.dossiers.balances.credited")}{" "}
        <span className="num text-ink">
          {formatMoney(balance.credited, balance.currency, language)}
        </span>
      </span>
      <span className="t3 text-xs">
        {t("library.dossiers.balances.paid")}{" "}
        <span className="num text-ink">
          {formatMoney(balance.paid, balance.currency, language)}
        </span>
      </span>
      <span className="ml-auto text-sm font-medium">
        {t("library.dossiers.balances.balance")}{" "}
        <span className="num">
          {formatMoney(balance.balance, balance.currency, language)}
        </span>
      </span>
    </div>
  );
}

function Balances({
  dossier,
  language,
}: {
  dossier: Dossier;
  language: string;
}) {
  const { t } = useTranslation("rooms");
  if (dossier.balances.length === 0) return null;
  return (
    <section
      aria-label={t("library.dossiers.balances.title")}
      className="flex flex-col gap-2"
    >
      <h3 className="eyebrow">{t("library.dossiers.balances.title")}</h3>
      {dossier.balances.map((balance) => (
        <BalanceLine
          key={balance.currency}
          balance={balance}
          language={language}
        />
      ))}
    </section>
  );
}

/** The open dossier: its balances and the timeline of its events. */
export function DossierDetail({
  workspaceId,
  dossier,
  canManage,
}: {
  workspaceId: string;
  dossier: Dossier;
  canManage: boolean;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <section
      aria-label={t("library.dossiers.detailLabel", {
        issuer: dossier.issuer,
        reference: dossier.reference,
      })}
      className="flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-col gap-0.5">
        <h2 className="text-base font-semibold">{dossier.issuer}</h2>
        <span className="t3 text-[13px]">{dossier.reference}</span>
      </div>
      <Balances dossier={dossier} language={i18n.language} />
      <section
        aria-label={t("library.dossiers.timeline")}
        className="flex flex-col gap-2"
      >
        <h3 className="eyebrow">{t("library.dossiers.timeline")}</h3>
        {dossier.events.length === 0 ? (
          <p className="t3 text-sm">{t("library.dossiers.noEvents")}</p>
        ) : (
          <ol className="relative m-0 flex list-none flex-col gap-3 border-line border-l p-0 pl-1">
            {dossier.events.map((entry) => (
              <DossierEventRow
                key={entry.id}
                workspaceId={workspaceId}
                entry={entry}
                canManage={canManage}
              />
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
