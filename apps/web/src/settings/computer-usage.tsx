import type { AgentSummary, ComputerUsage } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useComputerUsage } from "../computer/queries.ts";
import { memoryText, spentText } from "../computer/seat-state.ts";
import { NappingCat } from "../computer/sleeping.tsx";
import { PeriodChoice, UsageChart } from "../computer/usage-chart.tsx";
import {
  type AgentTotal,
  agentTotals,
  type Metric,
  type Period,
} from "../computer/usage-model.ts";
import { Segmented } from "../kit/controls.tsx";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { EmptyState, GaugeBars, GroupHead } from "./kit.tsx";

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
    <ol className="m-box">
      {totals.map((total) => {
        const agent = agents.get(total.agentId);
        if (agent === undefined) return null;
        const on = picked === agent.id;
        return (
          <li key={agent.id}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onPick(on ? undefined : agent.id)}
              className={cn("m-row", on && "m-on")}
            >
              <NappingCat agent={agent} size={32} asleep={false} />
              <span className="m-tx">{agent.name}</span>
              <GaugeBars calm ratio={total[metric] / max} />
              <b className="m-gv">{valueText(metric, total)}</b>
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
    <>
      <div className="m-pan">
        <div className="m-figs">
          <span className="m-fig">
            <b>
              {spentText(shown.reduce((sum, total) => sum + total.time, 0))}
            </b>
            {picked === undefined
              ? t("usage.everyone")
              : byId.get(picked)?.name}
          </span>
        </div>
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
    </>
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
    <section>
      <GroupHead
        title={t("usage.title")}
        action={
          usage.entries.length === 0 ? undefined : (
            <div className="flex flex-wrap items-center gap-[13px]">
              <Segmented
                label={t("usage.metric")}
                options={metrics.map((id) => ({ id, label: t(`usage.${id}`) }))}
                value={metric}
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
