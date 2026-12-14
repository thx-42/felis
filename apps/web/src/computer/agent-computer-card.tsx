import type { AgentSummary, ComputerUsage } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { MiniScreens } from "./mini-screens.tsx";
import {
  useComputer,
  useComputerUsage,
  useSeatControl,
  useWorkspaceComputers,
} from "./queries.ts";
import { ScreenPanel } from "./screen-panel.tsx";
import { computerName, memoryText, spentText } from "./seat-state.ts";
import { SeatState } from "./sleeping.tsx";
import { PeriodChoice, UsageChart } from "./usage-chart.tsx";
import { agentTotals, type Period } from "./usage-model.ts";

/** Its computer now: its window, how it is, and its few actions. */
function Place({ agent }: { agent: AgentSummary }) {
  const { t } = useTranslation("computer");
  const status = useComputer(agent.id).data;
  const list = useWorkspaceComputers(agent.workspaceId).data;
  const control = useSeatControl();
  const [screen, setScreen] = useState(false);
  const computer = list?.computers.find((one) => one.id === status?.computerId);
  const seat = status?.seat;
  if (!computer || !seat) return null;
  const asleep = seat.activity === null;
  return (
    <div className="card flex flex-col overflow-hidden">
      <MiniScreens
        computer={computer}
        agents={new Map([[agent.id, agent]])}
        only={agent.id}
        className="h-[210px]"
      />
      <div className="flex flex-1 flex-col gap-3.5 px-[18px] pt-4 pb-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="min-w-0 truncate font-semibold text-base">
            {computerName(computer)}
          </h3>
          <SeatState agent={seat} />
        </div>
        {control.error ? (
          <p role="alert" className="text-danger text-sm">
            {errorText(control.error)}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={control.isPending}
            onClick={() =>
              control.mutate({
                computerId: computer.id,
                agentId: agent.id,
                action: asleep ? "wake" : "sleep",
              })
            }
          >
            {t(asleep ? "actions.wake" : "actions.sleep")}
          </Button>
          {asleep ? null : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setScreen(true)}
            >
              {t("actions.see")}
            </Button>
          )}
        </div>
      </div>
      {screen ? (
        <ScreenPanel agentId={agent.id} onClose={() => setScreen(false)} />
      ) : null}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="t2">
      {label}
      <span className="num mt-0.5 block text-ink text-xl">{value}</span>
    </div>
  );
}

/** How much it uses computers, next to the workspace's other agents. */
function Usage({
  agent,
  usage,
  period,
  others,
}: {
  agent: AgentSummary;
  usage: ComputerUsage;
  period: Period;
  others: readonly string[];
}) {
  const { t } = useTranslation("computer");
  const totals = agentTotals(usage, others, period);
  const rank = totals.findIndex((total) => total.agentId === agent.id);
  const own = totals[rank];
  if (own === undefined) return null;
  return (
    <div className="card flex flex-col overflow-hidden">
      <div className="glow flex flex-1 flex-col gap-1.5 rounded-none border-0 border-line border-b p-5 shadow-none">
        <span className="num text-[40px] leading-[1.05]">
          {spentText(own.time)}
        </span>
        <span className="t2">
          {own.time === 0
            ? t("usage.unused")
            : rank === 0
              ? t("usage.first")
              : t("usage.rank", { rank: rank + 1, count: totals.length })}
        </span>
        <UsageChart usage={usage} period={period} agents={[agent]} />
      </div>
      <div className="grid grid-cols-3 gap-3.5 px-5 py-[18px] text-sm">
        <Fact label={t("state.browser")} value={spentText(own.browser)} />
        <Fact
          label={t("state.terminal")}
          value={spentText(own.time - own.browser)}
        />
        <Fact label={t("usage.memory")} value={memoryText(own.memory)} />
      </div>
    </div>
  );
}

/** The agent's computer and its use of it, side by side. */
export function AgentComputerCard({ agentId }: { agentId: string }) {
  const { t } = useTranslation("computer");
  const agents = useAgents().data?.agents ?? [];
  const agent = agents.find((one) => one.id === agentId);
  const usage = useComputerUsage(agent?.workspaceId).data;
  const [period, setPeriod] = useState<Period>("week");
  if (agent === undefined) return null;
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="h2 mr-auto">{t("agent.own")}</h2>
        <PeriodChoice value={period} onChange={setPeriod} />
      </div>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr))]">
        <Place agent={agent} />
        {usage ? (
          <Usage
            agent={agent}
            usage={usage}
            period={period}
            others={agents
              .filter((one) => one.workspaceId === agent.workspaceId)
              .map((one) => one.id)}
          />
        ) : null}
      </div>
    </section>
  );
}
