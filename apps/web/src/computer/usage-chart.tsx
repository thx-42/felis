import type { AgentSummary, ComputerUsage } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { spentText } from "./seat-state.ts";
import { type Period, usageBars } from "./usage-model.ts";

/** An agent's own colour, the one of its cat. */
export const agentColor = (agent: AgentSummary) =>
  `oklch(.74 .13 ${agent.appearance.hue})`;

/** Two choices or three, in a row. */
export function Segments<T extends string>({
  label,
  values,
  value,
  text,
  onChange,
}: {
  label: string;
  values: readonly T[];
  value: T;
  text: (value: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="seg" aria-label={label}>
      {values.map((one) => (
        <button
          key={one}
          type="button"
          className={cn(one === value && "on")}
          aria-pressed={one === value}
          onClick={() => onChange(one)}
        >
          {text(one)}
        </button>
      ))}
    </fieldset>
  );
}

export function PeriodChoice({
  value,
  onChange,
}: {
  value: Period;
  onChange: (value: Period) => void;
}) {
  const { t } = useTranslation("computer");
  return (
    <Segments
      label={t("usage.period")}
      values={["week", "month"]}
      value={value}
      text={(one) => t(`usage.${one}`)}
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
      className="mt-3.5 grid min-h-[170px] flex-1 auto-cols-fr grid-flow-col items-end gap-2.5"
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
          <span className="mt-1.5 truncate">{name(bar.from, index)}</span>
        </div>
      ))}
    </div>
  );
}
