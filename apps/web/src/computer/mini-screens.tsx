import type {
  AgentSummary,
  ComputerAgent,
  WorkspaceComputer,
} from "@felis/shared";
import { cn } from "../lib/cn.ts";
import { NappingCat } from "./sleeping.tsx";

/** The lines of a drawn window: a page has a picture, a terminal has not. */
const drawn = {
  browser: ["h-7 w-full bg-line-2", "w-4/5", "w-3/5", "w-1/3 bg-accent-strong"],
  terminal: [
    "w-2/5 bg-accent-strong",
    "w-5/6",
    "w-3/5",
    "w-1/3 bg-accent-strong",
    "w-3/4",
  ],
};

function MiniWindow({
  agent,
  summary,
}: {
  agent: ComputerAgent;
  summary: AgentSummary | undefined;
}) {
  if (agent.activity === null) {
    return (
      <div className="grid place-items-center rounded-sm border border-line bg-panel">
        <NappingCat agent={summary} size={34} />
      </div>
    );
  }
  return (
    <div className="relative flex flex-col gap-1.5 overflow-hidden rounded-sm border border-line-2 bg-surface px-2.5 pt-7 pb-2.5">
      <span className="absolute inset-x-0 top-0 h-[17px] bg-panel" />
      {drawn[agent.activity].map((line) => (
        <i
          key={line}
          className={cn("block h-1.5 rounded-[3px] bg-line-2", line)}
        />
      ))}
      <span className="absolute right-1.5 bottom-1.5">
        <NappingCat agent={summary} size={26} asleep={false} />
      </span>
    </div>
  );
}

const SHOWN = 4;

/** A computer at a glance: a window per agent, or the dark when it sleeps. */
export function MiniScreens({
  computer,
  agents,
  only,
  className,
}: {
  computer: WorkspaceComputer;
  agents: ReadonlyMap<string, AgentSummary>;
  /** Only this agent's window. */
  only?: string;
  className?: string;
}) {
  const shown = computer.agents
    .filter((agent) => only === undefined || agent.agentId === only)
    .slice(0, SHOWN);
  const dark =
    computer.state !== "running" ||
    (only !== undefined && shown[0]?.activity === null);
  if (dark) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "relative grid place-content-center overflow-hidden border-line border-b bg-bg",
          className,
        )}
      >
        <span className="fade fade-down o-15" />
        <NappingCat
          agent={only === undefined ? undefined : agents.get(only)}
          size={60}
        />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cn(
        "grid auto-cols-fr grid-flow-col gap-2 border-line border-b bg-linear-to-b from-raised to-navy p-3",
        className,
      )}
    >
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
