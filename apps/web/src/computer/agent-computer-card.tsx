import type { AgentSummary, ComputerUsage } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { GroupHead } from "../settings/kit.tsx";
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
    <div className="m-pan m-pcc">
      <MiniScreens
        computer={computer}
        agents={new Map([[agent.id, agent]])}
        only={agent.id}
        className="h-[210px]"
      />
      <Row
        title={<h3>{computerName(computer)}</h3>}
        aside={<SeatState agent={seat} />}
      />
      {control.error ? (
        <p role="alert" className="m-err">
          {errorText(control.error)}
        </p>
      ) : null}
      <div className="m-flx flex-wrap">
        {asleep ? null : (
          <Button size="sm" onClick={() => setScreen(true)}>
            {t("actions.see")}
          </Button>
        )}
        <Button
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
      </div>
      {screen ? (
        <ScreenPanel agentId={agent.id} onClose={() => setScreen(false)} />
      ) : null}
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
    <div className="m-pan">
      <div className="m-figs">
        <span className="m-fig">
          <b>{spentText(own.time)}</b>
          {own.time === 0
            ? t("usage.unused")
            : rank === 0
              ? t("usage.first")
              : t("usage.rank", { rank: rank + 1, count: totals.length })}
        </span>
        <span className="m-fig">
          <b>{spentText(own.browser)}</b>
          {t("state.browser")}
        </span>
        <span className="m-fig">
          <b>{memoryText(own.memory)}</b>
          {t("usage.memory")}
        </span>
      </div>
      <UsageChart usage={usage} period={period} agents={[agent]} />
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
    <section>
      <GroupHead
        title={t("agent.own")}
        action={<PeriodChoice value={period} onChange={setPeriod} />}
      />
      <div>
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
