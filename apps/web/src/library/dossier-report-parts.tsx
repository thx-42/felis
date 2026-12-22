import type { DossierReport } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { formatDays, formatMonth } from "./dossier-format.ts";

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

function isAnomalyKind(kind: string): kind is AnomalyKind {
  return (anomalyKinds as readonly string[]).includes(kind);
}

function dayValue(
  value: number | null,
  language: string,
  suffix: string,
): string {
  if (value === null) return "—";
  return `${formatDays(value, language)} ${suffix}`;
}

/** Per-month invoice cycle metrics, as returned by the server. */
export function DossierMetrics({
  metrics,
}: {
  metrics: DossierReport["metrics"];
}) {
  const { t, i18n } = useTranslation("rooms");
  const unit = t("library.dossiers.daysUnit");
  return (
    <section
      aria-label={t("library.dossiers.metrics.title")}
      className="flex flex-col gap-2"
    >
      <h2 className="text-sm font-semibold">
        {t("library.dossiers.metrics.title")}
      </h2>
      {metrics.length === 0 ? (
        <p className="t3 text-sm">{t("library.dossiers.metrics.empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="t3 border-line border-b text-xs">
                <th className="py-1.5 pr-3 font-medium">
                  {t("library.dossiers.metrics.month")}
                </th>
                <th className="py-1.5 pr-3 font-medium">
                  {t("library.dossiers.metrics.count")}
                </th>
                <th className="py-1.5 pr-3 font-medium">
                  {t("library.dossiers.metrics.open")}
                </th>
                <th className="py-1.5 pr-3 font-medium">
                  {t("library.dossiers.metrics.missing")}
                </th>
                <th className="py-1.5 pr-3 font-medium">
                  {t("library.dossiers.metrics.median")}
                </th>
                <th className="py-1.5 font-medium">
                  {t("library.dossiers.metrics.p90")}
                </th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((row) => (
                <tr
                  key={row.from}
                  className="border-line border-b last:border-b-0"
                >
                  <td className="py-1.5 pr-3">
                    {formatMonth(row.from, i18n.language)}
                  </td>
                  <td className="num py-1.5 pr-3">{row.count}</td>
                  <td className="num py-1.5 pr-3">{row.open}</td>
                  <td className="num py-1.5 pr-3">{row.missing}</td>
                  <td className="num py-1.5 pr-3">
                    {dayValue(row.medianDays, i18n.language, unit)}
                  </td>
                  <td className="num py-1.5">
                    {dayValue(row.p90Days, i18n.language, unit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Every anomaly found in the report, each one jumping to its dossier. */
export function DossierAnomalies({
  report,
  onSelect,
}: {
  report: DossierReport;
  onSelect: (dossierId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const dossiers = new Map(
    report.dossiers.map((dossier) => [dossier.id, dossier]),
  );
  return (
    <section
      aria-label={t("library.dossiers.anomalies.title")}
      className="flex flex-col gap-2"
    >
      <h2 className="text-sm font-semibold">
        {t("library.dossiers.anomalies.title")}
      </h2>
      {report.anomalies.length === 0 ? (
        <p className="t3 text-sm">{t("library.dossiers.anomalies.empty")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {report.anomalies.map((anomaly) => {
            const dossier = dossiers.get(anomaly.dossierId);
            const label = isAnomalyKind(anomaly.kind)
              ? t(`library.dossiers.anomalyKinds.${anomaly.kind}`)
              : anomaly.kind;
            const key = `${anomaly.dossierId}:${anomaly.kind}:${anomaly.eventIds.join(",")}`;
            return (
              <li
                key={key}
                className="card flex flex-wrap items-center gap-x-3 gap-y-1 p-2.5 text-sm"
              >
                <span className="text-warn">{label}</span>
                {dossier ? (
                  <button
                    type="button"
                    className="t3 truncate text-xs no-underline hover:text-ink"
                    onClick={() => onSelect(dossier.id)}
                  >
                    {dossier.issuer} · {dossier.reference}
                  </button>
                ) : (
                  <span className="t3 text-xs">{anomaly.dossierId}</span>
                )}
                <span className="t3 ml-auto text-xs">
                  {t("library.dossiers.anomalies.evidenceCount", {
                    value: anomaly.eventIds.length,
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
