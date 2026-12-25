import type { AgentSummary, ComputerUsage } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Segmented } from "../kit/controls.tsx";
import { spentText } from "./seat-state.ts";
import { type Period, usageBars } from "./usage-model.ts";

/** An agent's own colour, the one of its cat. */
export const agentColor = (agent: AgentSummary) =>
  `oklch(.74 .13 ${agent.appearance.hue})`;

export function PeriodChoice({
  value,
  onChange,
}: {
  value: Period;
  onChange: (value: Period) => void;
}) {
  const { t } = useTranslation("computer");
  return (
    <Segmented
      label={t("usage.period")}
      options={(["week", "month"] as const).map((id) => ({
        id,
        label: t(`usage.${id}`),
      }))}
      value={value}
      onChange={onChange}
    />
  );
}

/** Time in computers, a bar per day or week, a slice per agent. */
export function UsageChart({
  usage,
  period,
  agents,
  picked,
}: {
  usage: ComputerUsage;
  period: Period;
  agents: readonly AgentSummary[];
  /** The others fade behind this one. */
  picked?: string | undefined;
}) {
  const { t } = useTranslation("computer");
  const bars = usageBars(usage, period);
  const of = (bar: (typeof bars)[number], agent: AgentSummary) =>
    bar.time.get(agent.id) ?? 0;
  const totals = bars.map((bar) =>
    agents.reduce((sum, agent) => sum + of(bar, agent), 0),
  );
  const max = Math.max(...totals, 1);
  const name = (from: string, index: number) => {
    if (period === "week" && index === bars.length - 1) return t("usage.today");
    return new Intl.DateTimeFormat(
      currentLocale(),
      period === "week"
        ? { weekday: "short", timeZone: "UTC" }
        : { day: "numeric", month: "short", timeZone: "UTC" },
    ).format(Date.parse(from));
  };
  return (
    <div
      role="img"
      aria-label={bars
        .map(
          (bar, index) =>
            `${name(bar.from, index)} ${spentText(totals[index] ?? 0)}`,
        )
        .join(", ")}
      className="mt-[13px] grid min-h-[170px] flex-1 auto-cols-fr grid-flow-col items-end gap-[8px]"
    >
      {bars.map((bar, index) => (
        <div
          key={bar.from}
          className="flex h-full min-w-0 flex-col justify-end gap-0.5 text-center text-ink-2 text-xs"
        >
          {agents.map((agent) =>
            of(bar, agent) === 0 ? null : (
              <i
                key={agent.id}
                title={`${agent.name} · ${spentText(of(bar, agent))}`}
                className="block min-h-0.5 rounded-[3px] transition-opacity"
                style={{
                  height: `${(of(bar, agent) / max) * 82}%`,
                  background: agentColor(agent),
                  opacity:
                    picked === undefined || picked === agent.id ? 1 : 0.18,
                }}
              />
            ),
          )}
          <span className="mt-[5px] truncate">{name(bar.from, index)}</span>
        </div>
      ))}
    </div>
  );
}
