import { contextCategories, type LiveRun } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { firstTokenSeconds, formatSeconds } from "./live-model.ts";
import {
  categoryHues,
  compositionTotal,
  normalizeComposition,
} from "./trace-model.ts";
import {
  formatCompact,
  formatNumber,
  formatPercent,
  readWindowTokens,
} from "./use-trace.ts";

function Sparkline({ samples }: { samples: number[] }) {
  const shown = samples.slice(-12);
  const max = Math.max(1, ...shown);
  return (
    <span className="m-spk" aria-hidden="true">
      {shown.map((value, index) => (
        <i
          // biome-ignore lint/suspicious/noArrayIndexKey: each bar is a sample in time.
          key={index}
          style={{
            height: `${Math.round(2 + (value / max) * 32)}px`,
          }}
        />
      ))}
    </span>
  );
}

function Composition({ run }: { run: LiveRun }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const windowTokens = Math.max(readWindowTokens(run.model), 1);
  const composition = normalizeComposition(run.composition);
  const total = compositionTotal(composition);
  return (
    <div className="m-live-comp">
      <div className="m-cbr" role="img" aria-label={t("live.modelInput")}>
        {contextCategories.map((category) => {
          const value = composition[category];
          if (value <= 0) return null;
          return (
            <i
              key={category}
              style={{
                ...skin({ h: categoryHues[category] }),
                flex: String(value),
              }}
            />
          );
        })}
      </div>
      <span className="m-live-usage">
        {t("live.windowUsage", {
          used: formatCompact(total, locale),
          window: formatCompact(windowTokens, locale),
          percent: formatPercent(total, windowTokens, locale),
        })}
      </span>
      <span className="m-live-tags">
        {contextCategories.map((category) => (
          <span
            key={category}
            className="m-live-tag"
            style={skin({ h: categoryHues[category] })}
          >
            <i />
            {t(`categories.${category}`)}
            <b>{formatCompact(composition[category], locale)}</b>
          </span>
        ))}
      </span>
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
  const locale = currentLocale();
  const ttft = firstTokenSeconds(run);
  const last = samples.at(-1);
  return (
    <>
      <div className="m-lvb">
        <span>
          <b>{ttft === null ? "—" : formatSeconds(ttft, locale)}</b>
          {t("live.firstToken")}
        </span>
        <span>
          <b>
            {last === undefined ? "—" : formatNumber(Math.round(last), locale)}
          </b>
          {t("live.tokensPerSecond")}
        </span>
        <Sparkline samples={samples} />
      </div>
      <div className="m-live-more">
        <span>
          <b>{formatNumber(run.outputTokens, locale)}</b>
          {t("live.tokensOut")}
        </span>
        <span>
          <b>{formatNumber(run.step, locale)}</b>
          {t("live.step")}
        </span>
      </div>
      <Composition run={run} />
      {run.threadId === threadId ? (
        <button type="button" className="m-live-link" onClick={onOpenHistory}>
          {t("live.openHistory")}
        </button>
      ) : null}
    </>
  );
}
