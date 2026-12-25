import type { UsageReport } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { moneyText, tokensText } from "./format.ts";
import { change } from "./usage-model.ts";

function Figure({
  label,
  value,
  note,
  good = false,
}: {
  label: string;
  value: string;
  note: ReactNode;
  good?: boolean;
}) {
  return (
    <span className="m-fig">
      {label}
      <b className={good ? "text-ok" : undefined}>{value}</b>
      <small>{note}</small>
    </span>
  );
}

/** Four figures: tokens, their API value, what was paid, what the subscriptions saved. */
export function UsageTiles({ report }: { report: UsageReport }) {
  const { t } = useTranslation("settings");
  const delta = change(report);
  const { cost } = report.totals;
  const { paid } = report;
  const saved = cost !== null && paid !== null && paid > 0 ? cost - paid : null;
  const subscriptions = report.providers.filter(
    (one) => one.subscription,
  ).length;
  return (
    <div className="m-pan m-figs">
      <Figure
        label={t("usage.tiles.tokens")}
        value={tokensText(report.totals.tokens)}
        note={
          delta === null
            ? t("usage.tiles.noBefore")
            : t(delta >= 0 ? "usage.tiles.up" : "usage.tiles.down", {
                value: Math.abs(delta),
              })
        }
      />
      <Figure
        label={t("usage.tiles.value")}
        value={cost === null ? "—" : moneyText(cost)}
        note={t(
          cost === null ? "usage.tiles.valueUnknown" : "usage.tiles.valueHint",
        )}
      />
      <Figure
        label={t("usage.tiles.paid")}
        value={paid === null ? "—" : moneyText(paid)}
        note={
          paid === null
            ? t("usage.tiles.paidUnknown")
            : t("usage.tiles.paidHint", { count: subscriptions })
        }
      />
      <Figure
        label={t("usage.tiles.saved")}
        value={saved === null ? "—" : moneyText(Math.max(0, saved))}
        good={saved !== null && saved > 0}
        note={
          saved === null || paid === null || cost === null
            ? t("usage.tiles.savedUnknown")
            : t("usage.tiles.savedHint", { ratio: (cost / paid).toFixed(1) })
        }
      />
    </div>
  );
}
