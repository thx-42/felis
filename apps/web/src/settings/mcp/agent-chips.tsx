import { useTranslation } from "react-i18next";
import { AgentChecks } from "../../picker/agent-checks.tsx";
import { pickableAgent } from "../../picker/pickable.ts";
import type { AccessAgent } from "./access-grants.ts";

type Props = {
  /** The server these ticks give, named in each box's label. */
  server: string;
  agents: AccessAgent[];
  /** A local server runs in a computer: an agent without one cannot hold it. */
  local: boolean;
  given: (agent: AccessAgent) => boolean;
  onToggle: (agent: AccessAgent) => void;
  disabled?: boolean;
};

/** Who may use a server: one chip per agent, ticked in one click. */
export function AgentChips(props: Props) {
  const { t } = useTranslation("mcp");
  const { server, agents, local, given, onToggle, disabled } = props;
  const blocked = agents.some((agent) => local && !agent.computer);
  return (
    <div className="flex flex-col gap-[5px]">
      <AgentChecks
        legend={server}
        hideLegend
        options={agents.map((agent) => ({
          ...pickableAgent(agent, agent.memberId),
          disabled: local && !agent.computer && !given(agent),
        }))}
        picked={agents.filter(given).map((agent) => agent.memberId)}
        disabled={disabled === true}
        boxLabel={(one) => t("access.give", { agent: one.displayName, server })}
        onToggle={(id) => {
          const agent = agents.find((entry) => entry.memberId === id);
          if (agent) onToggle(agent);
        }}
      />
      {blocked ? (
        <p className="text-xs text-ink-3">{t("access.needsComputer")}</p>
      ) : null}
    </div>
  );
}
