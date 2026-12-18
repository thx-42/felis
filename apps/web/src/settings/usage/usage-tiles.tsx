import type { UsageReport } from "@felis/shared";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { moneyText, tokensText } from "./format.ts";
import { bucketTotals, change } from "./usage-model.ts";

function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const last = Math.max(1, values.length - 1);
  const points = values
    .map(
      (v, i) =>
        `${((i / last) * 100).toFixed(1)},${(24 - (v / max) * 22).toFixed(1)}`,
    )
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 26"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mt-auto h-[26px] w-full"
    >
      <polyline
        points={points}
        fill="none"
        stroke="var(--series-1)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Tile({
  label,
  value,
  unit,
  note,
  tint,
  tone,
  children,
}: {
  label: string;
  value: string;
  unit?: string | undefined;
  note: ReactNode;
  tint?: string | undefined;
  tone?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="relative flex flex-col gap-1.5 overflow-hidden rounded-lg border border-line bg-surface px-4.5 py-4">
      {tint ? (
        <span
          aria-hidden="true"
          className="fade fade-down pointer-events-none opacity-10"
          style={{ "--fade": tint } as CSSProperties}
        />
      ) : null}
      <span className="eyebrow relative">{label}</span>
      <span
        className="num relative text-[30px] leading-[1.1] tracking-[-0.03em]"
        style={tone ? { color: tone } : undefined}
      >
        {value}
        {unit ? (
          <small className="ml-1 text-[15px] font-medium text-ink-2">
            {unit}
          </small>
        ) : null}
      </span>
      <span className="relative text-[13px] text-ink-3">{note}</span>
      {children}
    </div>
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
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile
        label={t("usage.tiles.tokens")}
        value={tokensText(report.totals.tokens)}
        note={
          delta === null
            ? t("usage.tiles.noBefore")
            : t(delta >= 0 ? "usage.tiles.up" : "usage.tiles.down", {
                value: Math.abs(delta),
              })
        }
      >
        <Spark values={bucketTotals(report)} />
      </Tile>
      <Tile
        label={t("usage.tiles.value")}
        value={cost === null ? "—" : moneyText(cost)}
        note={t(
          cost === null ? "usage.tiles.valueUnknown" : "usage.tiles.valueHint",
        )}
      />
      <Tile
        label={t("usage.tiles.paid")}
        value={paid === null ? "—" : moneyText(paid)}
        note={
          paid === null
            ? t("usage.tiles.paidUnknown")
            : t("usage.tiles.paidHint", { count: subscriptions })
        }
      />
      <Tile
        label={t("usage.tiles.saved")}
        value={saved === null ? "—" : moneyText(Math.max(0, saved))}
        tint={saved !== null && saved > 0 ? "var(--ok)" : undefined}
        tone={saved !== null && saved > 0 ? "var(--ok)" : undefined}
        note={
          saved === null || paid === null || cost === null
            ? t("usage.tiles.savedUnknown")
            : t("usage.tiles.savedHint", { ratio: (cost / paid).toFixed(1) })
        }
      />
    </div>
  );
}
