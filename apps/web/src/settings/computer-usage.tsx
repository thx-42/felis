import type { AgentSummary, ComputerUsage } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useComputerUsage } from "../computer/queries.ts";
import { memoryText, spentText } from "../computer/seat-state.ts";
import { NappingCat } from "../computer/sleeping.tsx";
import {
  agentColor,
  PeriodChoice,
  Segments,
  UsageChart,
} from "../computer/usage-chart.tsx";
import {
  type AgentTotal,
  agentTotals,
  type Metric,
  type Period,
} from "../computer/usage-model.ts";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { EmptyState, GroupHead } from "./kit.tsx";

const metrics: Metric[] = ["time", "memory", "cpu"];
const valueText = (metric: Metric, total: AgentTotal) =>
  metric === "memory" ? memoryText(total.memory) : spentText(total[metric]);

/** The agents, the one that uses computers most first; a click singles one out. */
function Ranking({
  totals,
  agents,
  metric,
  picked,
  onPick,
}: {
  totals: readonly AgentTotal[];
  agents: ReadonlyMap<string, AgentSummary>;
  metric: Metric;
  picked: string | undefined;
  onPick: (agentId: string | undefined) => void;
}) {
  const max = Math.max(totals[0]?.[metric] ?? 0, 1);
  return (
    <ol className="flex flex-col justify-center gap-0.5 p-3">
      {totals.map((total, index) => {
        const agent = agents.get(total.agentId);
        if (agent === undefined) return null;
        const on = picked === agent.id;
        return (
          <li key={agent.id}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onPick(on ? undefined : agent.id)}
              className={cn(
                "grid w-full cursor-pointer grid-cols-[18px_34px_minmax(0,1fr)_auto] items-center gap-3 rounded-md p-2.5 text-left hover:bg-hover",
                on && "bg-hover",
              )}
            >
              <span className="num t3">{index + 1}</span>
              <NappingCat agent={agent} size={34} asleep={false} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{agent.name}</span>
                <span className="bar mt-1.5 block">
                  <i
                    style={{
                      width: `${(total[metric] / max) * 100}%`,
                      background: agentColor(agent),
                    }}
                  />
                </span>
              </span>
              <span className="num">{valueText(metric, total)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Board({
  usage,
  agents,
  metric,
  period,
}: {
  usage: ComputerUsage;
  agents: readonly AgentSummary[];
  metric: Metric;
  period: Period;
}) {
  const { t } = useTranslation("computer");
  const [picked, setPicked] = useState<string>();
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const totals = agentTotals(usage, [...byId.keys()], period, metric);
  const shown = totals.filter(
    (total) => picked === undefined || total.agentId === picked,
  );
  // The order of the slices stays put whatever is measured.
  const byTime = agentTotals(usage, [...byId.keys()], "month")
    .map((total) => byId.get(total.agentId))
    .filter((agent) => agent !== undefined);
  return (
    <div className="card grid overflow-hidden md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="glow flex flex-col gap-1.5 rounded-none border-0 border-line p-5 shadow-none max-md:border-b md:border-r">
        <span className="t2">
          {picked === undefined ? t("usage.everyone") : byId.get(picked)?.name}
        </span>
        <span className="num text-[40px] leading-[1.05]">
          {spentText(shown.reduce((sum, total) => sum + total.time, 0))}
        </span>
        <span className="t2">{t("usage.unit")}</span>
        <UsageChart
          usage={usage}
          period={period}
          agents={byTime}
          picked={picked}
        />
      </div>
      <Ranking
        totals={totals}
        agents={byId}
        metric={metric}
        picked={picked}
        onPick={setPicked}
      />
    </div>
  );
}

/** Who uses computers most: by time, memory or processor. */
export function ComputerUsageSection({
  workspaceId,
  agents,
}: {
  workspaceId: string;
  agents: readonly AgentSummary[];
}) {
  const { t } = useTranslation("computer");
  const usage = useComputerUsage(workspaceId).data;
  const [metric, setMetric] = useState<Metric>("time");
  const [period, setPeriod] = useState<Period>("week");
  if (usage === undefined || agents.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <GroupHead
        title={t("usage.title")}
        action={
          usage.entries.length === 0 ? undefined : (
            <div className="flex flex-wrap items-center gap-3">
              <Segments
                label={t("usage.metric")}
                values={metrics}
                value={metric}
                text={(one) => t(`usage.${one}`)}
                onChange={setMetric}
              />
              <PeriodChoice value={period} onChange={setPeriod} />
            </div>
          )
        }
      />
      {usage.entries.length === 0 ? (
        <EmptyState icon={icons.computers} text={t("usage.empty")} />
      ) : (
        <Board usage={usage} agents={agents} metric={metric} period={period} />
      )}
    </section>
  );
}
