import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { AgentRow } from "../dms/agent-row.tsx";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { Chips, SearchField } from "../kit/controls.tsx";
import { Sheet } from "../kit/sheet.tsx";

/** Under this many, one look is enough: nothing to filter. */
const worthFiltering = 6;

const states = ["all", "free", "busy"] as const;
type State = (typeof states)[number];

/** All the agents of a space: search by name or trade, free or at work. */
export function AgentsSheet({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("shell");
  const [query, setQuery] = useState("");
  const [state, setState] = useState<State>("all");
  const { mine, others } = useSpaceAgents(workspaceId);
  const newAgent = useNewAgent();
  const wanted = query.trim().toLowerCase();
  const everyone = [...(mine ? [mine] : []), ...others];
  const shown = everyone.filter(
    ({ agent }) =>
      `${agent.name} ${agent.title}`.toLowerCase().includes(wanted) &&
      (state === "all" || agent.busy === (state === "busy")),
  );
  return (
    <Sheet title={t("agents.title")} onClose={onClose}>
      <SearchField
        placeholder={t("agents.search")}
        value={query}
        onChange={setQuery}
      />
      {everyone.length < worthFiltering ? null : (
        <Chips
          label={t("agents.title")}
          value={state}
          options={states.map((id) => ({ id, label: t(`agents.${id}`) }))}
          onChange={setState}
        />
      )}
      <div className="m-box mt-[13px]">
        {shown.map((entry) => (
          <AgentRow
            key={entry.agent.id}
            entry={entry}
            size={40}
            onOpen={onClose}
          />
        ))}
        {shown.length === 0 ? (
          <p className="m-emp">{t("agents.none")}</p>
        ) : null}
      </div>
      <div className="flex gap-2">
        <Link to="/agents" className="m-bt flex-1" onClick={onClose}>
          {t("agents.manage")}
        </Link>
        <button
          type="button"
          className="m-bt m-go flex-1"
          onClick={() => {
            onClose();
            newAgent(workspaceId);
          }}
        >
          {t("agents.new")}
        </button>
      </div>
    </Sheet>
  );
}
