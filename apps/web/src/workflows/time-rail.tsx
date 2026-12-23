import type { WorkflowRunView } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { runMomentLabel, statusHue } from "./run-labels.ts";

/** The past runs as a rail: the further left, the older; the one shown is lit. */
export function TimeRail({
  runs,
  selectedRunId,
  onSelect,
  onLatest,
}: {
  runs: readonly WorkflowRunView[];
  selectedRunId: string | undefined;
  onSelect: (id: string) => void;
  onLatest: () => void;
}) {
  const { t } = useTranslation("workflows");
  const locale = currentLocale();
  if (runs.length === 0) {
    return (
      <div className="wf-rail">
        <div className="m-tml">
          <b>{t("rail.empty")}</b>
        </div>
      </div>
    );
  }
  const ordered = [...runs].reverse();
  const latest = ordered[ordered.length - 1];
  const selectedId = selectedRunId ?? latest?.id;
  const selectedIndex = ordered.findIndex((run) => run.id === selectedId);
  const current =
    ordered[selectedIndex] ?? latest ?? ordered[ordered.length - 1];
  if (current === undefined) return null;
  const atLatest = current.id === latest?.id;
  return (
    <div className="wf-rail">
      <div className="m-tml">
        <b>{runMomentLabel(current, locale, t)}</b>
        {atLatest ? (
          <span>{t("rail.hint")}</span>
        ) : (
          <button type="button" onClick={onLatest}>
            {t("rail.now")}
          </button>
        )}
      </div>
      <fieldset className="m-grn wf-rail-group">
        <legend className="sr-only">{t("rail.label")}</legend>
        {ordered.map((run, index) => {
          const bars = Array.from(
            { length: Math.max(1, Math.min(8, run.steps.length)) },
            (_, bar) => `${run.id}-bar-${bar}`,
          );
          return (
            <button
              key={run.id}
              type="button"
              className={cn(
                index === selectedIndex && "m-on",
                index < selectedIndex && "m-f",
              )}
              style={skin({ h: statusHue(run.status) })}
              aria-label={runMomentLabel(run, locale, t)}
              aria-pressed={index === selectedIndex}
              onClick={() => onSelect(run.id)}
            >
              {bars.map((bar) => (
                <s key={bar} />
              ))}
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
