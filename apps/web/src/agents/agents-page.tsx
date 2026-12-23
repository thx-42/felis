import type { AgentSummary } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDms } from "../dms/queries.ts";
import { UnreadDot } from "../dms/unread-dot.tsx";
import { Box, IconButton, Pix } from "../kit/bits.tsx";
import { Chips, SearchField, Tabs } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { ModelLabel } from "../models/model-label.tsx";
import { useMe } from "../onboarding/queries.ts";
import { Face } from "../shell/faces.tsx";
import { SpacePage } from "../shell/space-page.tsx";
import { useWhere } from "../shell/where.ts";
import { AgentsTrash } from "./agents-trash.tsx";
import { type Availability, filterAgents } from "./filter.ts";
import { NewAgentButton } from "./new-agent-button.tsx";
import { useAgents } from "./queries.ts";
import { inScope, type Scope, workspaceFor } from "./scope.ts";
import { useSendAgentDm } from "./use-send-dm.ts";

const availabilities = [
  "all",
  "available",
  "busy",
] as const satisfies readonly Availability[];

/** One agent: a click opens its settings, the bubble writes to it. */
function AgentLine({
  agent,
  place,
  unread,
  pending,
  onWrite,
}: {
  agent: AgentSummary;
  place: string;
  unread: number;
  pending: boolean;
  onWrite: () => void;
}) {
  const { t } = useTranslation("agents");
  const navigate = useNavigate();
  return (
    <li className="m-row">
      <button
        type="button"
        className="m-open"
        onClick={() =>
          void navigate({
            to: "/agents/$agentId",
            params: { agentId: agent.id },
          })
        }
      >
        <Face who={agent} size={44} />
        <span className="m-tx">
          <b>{agent.name}</b>
          <p>
            {[agent.title, agent.personal ? t("list.personal") : place]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </span>
        <ModelLabel model={agent.model} className="m-val max-md:hidden" />
        {agent.busy ? <Pix /> : null}
        <UnreadDot count={unread} />
      </button>
      <IconButton
        name="msg"
        label={`${t("list.dm")} · ${agent.name}`}
        disabled={pending}
        onClick={onWrite}
      />
      <Icon name="go" />
    </li>
  );
}

function AgentList({ shown }: { shown: readonly AgentSummary[] }) {
  const { t } = useTranslation("agents");
  const dms = useDms().data?.dms ?? [];
  const workspaces = useMe().data?.workspaces ?? [];
  const dm = useSendAgentDm();
  return (
    <>
      {dm.error === undefined ? null : (
        <p role="alert" className="m-err">
          {dm.error}
        </p>
      )}
      {shown.length === 0 ? (
        <p className="m-emp">{t("list.noMatch")}</p>
      ) : (
        <Box>
          <ul>
            {shown.map((agent) => (
              <AgentLine
                key={agent.id}
                agent={agent}
                place={
                  workspaces.find(({ id }) => id === agent.workspaceId)?.name ??
                  ""
                }
                unread={
                  dms.find((one) => one.agentId === agent.id)?.unread ?? 0
                }
                pending={dm.pending}
                onWrite={() => dm.send(agent)}
              />
            ))}
          </ul>
        </Box>
      )}
    </>
  );
}

const toScope = (id: string): Scope =>
  id === "all" || id === "personal" ? id : { workspaceId: id };

/** Every agent one can reach, of all one's spaces. */
export function AgentsPage() {
  const { t } = useTranslation(["agents", "common"]);
  const agents = useAgents();
  const { workspaceId } = useWhere();
  const workspaces = useMe().data?.workspaces ?? [];
  const [query, setQuery] = useState("");
  const [state, setState] = useState<Availability>("all");
  const [place, setPlace] = useState("all");
  const scope = toScope(place);
  const all = agents.data?.agents ?? [];
  const inside = all.filter((agent) => inScope(agent, scope));
  return (
    <SpacePage workspaceId={workspaceId ?? ""}>
      <PageHead
        title={t("list.title")}
        action={
          <NewAgentButton
            workspaces={workspaces}
            target={workspaceFor(scope, workspaces)}
          />
        }
      />
      <div className="m-narrow">
        <Tabs
          label={t("scope.label")}
          value={place}
          options={[
            { id: "all", label: t("scope.all") },
            { id: "personal", label: t("scope.personal") },
            ...workspaces.map(({ id, name }) => ({ id, label: name })),
          ]}
          onChange={setPlace}
        />
        <SearchField
          placeholder={t("list.search")}
          value={query}
          onChange={setQuery}
        />
        <Chips
          label={t("list.filterLabel")}
          value={state}
          options={availabilities.map((id) => ({
            id,
            label: t(`list.filters.${id}`),
          }))}
          onChange={setState}
        />
        {agents.isError ? (
          <p role="alert" className="m-err">
            {t("list.loadError")}
          </p>
        ) : agents.isPending ? (
          <p className="m-emp">{t("common:loading")}</p>
        ) : inside.length === 0 ? (
          <p className="m-emp">{t("list.empty")}</p>
        ) : (
          <AgentList shown={filterAgents(inside, query, state)} />
        )}
        {workspaceId ? <AgentsTrash workspaceId={workspaceId} /> : null}
      </div>
    </SpacePage>
  );
}
