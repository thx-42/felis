import type {
  AgentSummary,
  ComputerAgent,
  WorkspaceComputer,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { NappingCat } from "./sleeping.tsx";

/** The lines of a drawn window, by width: a terminal writes shorter ones. */
const drawn = {
  browser: ["45%", "100%", "80%", "96%", "60%"],
  terminal: ["30%", "70%", "50%", "85%", "40%"],
};

function MiniWindow({
  agent,
  summary,
}: {
  agent: ComputerAgent;
  summary: AgentSummary | undefined;
}) {
  if (agent.activity === null)
    return (
      <div className="m-nap">
        <NappingCat agent={summary} size={34} />
      </div>
    );
  return (
    <div className="m-win">
      {drawn[agent.activity].map((width) => (
        <i key={width} style={{ width }} />
      ))}
    </div>
  );
}

const SHOWN = 4;

/** A computer at a glance: a window per agent, or who it waits for when it sleeps. */
export function MiniScreens({
  computer,
  agents,
  only,
}: {
  computer: WorkspaceComputer;
  agents: ReadonlyMap<string, AgentSummary>;
  /** Only this agent's window. */
  only?: string;
}) {
  const { t } = useTranslation("computer");
  const shown = computer.agents
    .filter((agent) => only === undefined || agent.agentId === only)
    .slice(0, SHOWN);
  const dark =
    computer.state !== "running" ||
    shown.every((agent) => agent.activity === null);
  if (dark) {
    const name = agents.get(shown[0]?.agentId ?? "")?.name;
    return (
      <div className="m-scrn m-z">
        {name === undefined ? (
          <NappingCat size={48} />
        ) : (
          t("computers.wakesFor", { name })
        )}
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="m-scrn m-scrs">
      {shown.map((agent) => (
        <MiniWindow
          key={agent.agentId}
          agent={agent}
          summary={agents.get(agent.agentId)}
        />
      ))}
    </div>
  );
}
