import type { DossierReport } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { formatDays, formatMonth } from "./dossier-format.ts";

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
    <>
      <h2 className="m-sec">{t("library.dossiers.metrics.title")}</h2>
      <div className="m-pan overflow-x-auto!">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="t3 border-line border-b text-xs">
              <th className="py-[5px] pr-[13px] font-medium">
                {t("library.dossiers.metrics.month")}
              </th>
              <th className="py-[5px] pr-[13px] font-medium">
                {t("library.dossiers.metrics.count")}
              </th>
              <th className="py-[5px] pr-[13px] font-medium">
                {t("library.dossiers.metrics.open")}
              </th>
              <th className="py-[5px] pr-[13px] font-medium">
                {t("library.dossiers.metrics.missing")}
              </th>
              <th className="py-[5px] pr-[13px] font-medium">
                {t("library.dossiers.metrics.median")}
              </th>
              <th className="py-[5px] font-medium">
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
                <td className="py-[5px] pr-[13px]">
                  {formatMonth(row.from, i18n.language)}
                </td>
                <td className="num py-[5px] pr-[13px]">{row.count}</td>
                <td className="num py-[5px] pr-[13px]">{row.open}</td>
                <td className="num py-[5px] pr-[13px]">{row.missing}</td>
                <td className="num py-[5px] pr-[13px]">
                  {dayValue(row.medianDays, i18n.language, unit)}
                </td>
                <td className="num py-[5px]">
                  {dayValue(row.p90Days, i18n.language, unit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
