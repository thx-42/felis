import type { DossierReport } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { DossierEventRow } from "./dossier-event.tsx";
import { formatMoney } from "./dossier-format.ts";

type Dossier = DossierReport["dossiers"][number];
type Anomaly = DossierReport["anomalies"][number];

const anomalyKinds = [
  "missingCurrency",
  "amountOverflow",
  "missingAmount",
  "mixedCurrencies",
  "negativeBalance",
  "creditExceedsInvoiced",
  "futureDate",
  "missingReceipt",
  "paymentBeforeInvoice",
  "circuitOutOfOrder",
  "incompleteCircuit",
  "duplicate",
] as const;
type AnomalyKind = (typeof anomalyKinds)[number];

const isAnomalyKind = (kind: string): kind is AnomalyKind =>
  (anomalyKinds as readonly string[]).includes(kind);

/** Billed, paid, still owed; one line per currency. */
function Balance({ balance }: { balance: Dossier["balances"][number] }) {
  const { t, i18n } = useTranslation("rooms");
  const money = (amount: number) =>
    formatMoney(amount, balance.currency, i18n.language);
  return (
    <div className="m-sol">
      <span>
        {t("library.dossiers.balances.invoiced")}
        <b>{money(balance.invoiced)}</b>
      </span>
      {balance.credited === 0 ? null : (
        <span>
          {t("library.dossiers.balances.credited")}
          <b>{money(balance.credited)}</b>
        </span>
      )}
      <span>
        {t("library.dossiers.balances.paid")}
        <b>{money(balance.paid)}</b>
      </span>
      <span>
        {t("library.dossiers.balances.balance")}
        <b>{money(balance.balance)}</b>
      </span>
    </div>
  );
}

function Opened({
  workspaceId,
  dossier,
  anomalies,
  canManage,
}: {
  workspaceId: string;
  dossier: Dossier;
  anomalies: readonly Anomaly[];
  canManage: boolean;
}) {
  const { t } = useTranslation("rooms");
  return (
    <>
      {dossier.events.length === 0 ? (
        <p className="mt-[13px]">{t("library.dossiers.noEvents")}</p>
      ) : (
        <ol
          className="m-tl list-none p-0"
          aria-label={t("library.dossiers.timeline")}
        >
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
      {dossier.balances.map((balance) => (
        <Balance key={balance.currency} balance={balance} />
      ))}
      {anomalies.map(({ kind, eventIds }) => (
        <p
          key={`${kind}:${eventIds.join(",")}`}
          className="mt-[13px] text-warn!"
        >
          {isAnomalyKind(kind)
            ? t(`library.dossiers.anomalyKinds.${kind}`)
            : kind}
        </p>
      ))}
    </>
  );
}

/** One folder: closed, its name and its steps; open, its timeline and what is owed. */
export function DossierCard({
  open,
  onOpen,
  ...props
}: Parameters<typeof Opened>[0] & {
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const { t } = useTranslation("rooms");
  const { issuer, reference, events } = props.dossier;
  const doubt =
    props.anomalies.length > 0 || events.some(({ confirmed }) => !confirmed);
  return (
    <section
      className="m-pan"
      aria-label={t("library.dossiers.detailLabel", { issuer, reference })}
    >
      <button
        type="button"
        className="m-flx w-full text-left"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
      >
        <span className="m-gr min-w-0">
          <h3 className="wrap-anywhere">{issuer}</h3>
          <p>
            {reference}, {t("library.dossiers.steps", { count: events.length })}
          </p>
        </span>
        {doubt ? <Pill tone="ask">{t("library.dossiers.toCheck")}</Pill> : null}
        <Icon name={open ? "down" : "go"} />
      </button>
      {open ? <Opened {...props} /> : null}
    </section>
  );
}
