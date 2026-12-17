import { contextCategories, type LiveRun } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { firstTokenSeconds, formatSeconds } from "./live-model.ts";
import {
  categoryColors,
  compositionTotal,
  normalizeComposition,
} from "./trace-model.ts";
import {
  formatCompact,
  formatNumber,
  formatPercent,
  readWindowTokens,
} from "./use-trace.ts";

function Kpi({
  label,
  value,
  unit,
}: {
  label: string;
  value: string;
  unit?: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-0.5 bg-surface px-2.5 py-2.5">
      <span className="text-[11.5px] text-ink-3">{label}</span>
      <span className="num text-[17px]">
        {value}
        {unit === undefined ? null : (
          <small className="ml-1 font-sans text-[11.5px] font-normal text-ink-3">
            {unit}
          </small>
        )}
      </span>
    </div>
  );
}

function KpiGrid({ run, samples }: { run: LiveRun; samples: number[] }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const ttft = firstTokenSeconds(run);
  const last = samples.at(-1);
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--r)] border border-line bg-line">
      <Kpi
        label={t("live.firstToken")}
        value={ttft === null ? "—" : formatSeconds(ttft, locale)}
      />
      <Kpi
        label={t("live.speed")}
        value={
          last === undefined ? "—" : formatNumber(Math.round(last), locale)
        }
        unit={t("live.tokensPerSecond")}
      />
      <Kpi
        label={t("live.tokensOut")}
        value={formatNumber(run.outputTokens, locale)}
      />
      <Kpi label={t("live.step")} value={formatNumber(run.step, locale)} />
    </div>
  );
}

function Sparkline({ samples }: { samples: number[] }) {
  const { t } = useTranslation("devtools");
  const max = Math.max(1, ...samples);
  const span = Math.max(1, samples.length - 1);
  const points = samples
    .map((value, index) => {
      const x = samples.length === 1 ? 14.5 : (index / span) * 29;
      const y = 32 - Math.min(1, value / max) * 28;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
  return (
    <div className="flex flex-col gap-1">
      <svg
        viewBox="0 0 29 34"
        preserveAspectRatio="none"
        className="h-[34px] w-full"
        aria-hidden="true"
      >
        {samples.length === 0 ? null : (
          <polyline
            points={points}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={1.2}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <span className="text-xs text-ink-3">{t("live.speedCaption")}</span>
    </div>
  );
}

function Composition({ run }: { run: LiveRun }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const windowTokens = readWindowTokens(run.model);
  const composition = normalizeComposition(run.composition);
  const total = compositionTotal(composition);
  function barWidth(tokens: number): string {
    if (windowTokens <= 0) return "0%";
    return `${Math.max(0, (tokens / windowTokens) * 100)}%`;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[12.5px] font-semibold text-ink">
        {t("live.modelInput")}
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-line-2">
        {contextCategories.map((category) => (
          <i
            key={category}
            style={{
              width: barWidth(composition[category]),
              background: categoryColors[category],
            }}
          />
        ))}
      </div>
      <div className="text-xs text-ink-3">
        {t("live.windowUsage", {
          used: formatCompact(total, locale),
          window: formatCompact(windowTokens, locale),
          percent: formatPercent(total, windowTokens, locale),
        })}
      </div>
      <div className="mt-1 flex flex-col">
        {contextCategories.map((category) => (
          <div
            key={category}
            className="grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-2 py-0.5 text-[12.5px] text-ink-2"
          >
            <i
              className="size-2.5 rounded-[3px]"
              style={{ background: categoryColors[category] }}
            />
            <span className="truncate">{t(`categories.${category}`)}</span>
            <span className="font-mono text-xs text-ink tabular-nums">
              {formatCompact(composition[category], locale)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DevtoolsLiveSide({
  run,
  samples,
  threadId,
  onOpenHistory,
}: {
  run: LiveRun;
  samples: number[];
  threadId: string;
  onOpenHistory: () => void;
}) {
  const { t } = useTranslation("devtools");
  return (
    <aside className="flex min-h-0 flex-col gap-3.5 overflow-auto border-l border-line p-3.5 max-[1100px]:hidden">
      <KpiGrid run={run} samples={samples} />
      <Sparkline samples={samples} />
      <Composition run={run} />
      {run.threadId === threadId ? (
        <button
          type="button"
          className="bg-transparent p-0 text-left text-[12.5px] text-accent hover:underline"
          onClick={onOpenHistory}
        >
          {t("live.openHistory")}
        </button>
      ) : null}
    </aside>
  );
}
