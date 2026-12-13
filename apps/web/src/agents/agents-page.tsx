import type { AgentSummary } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDms, useOpenDm } from "../dms/queries.ts";
import { ApiError } from "../lib/api.ts";
import { useMe } from "../onboarding/queries.ts";
import { useAgentStatuses } from "../presence/queries.ts";
import { Input } from "../ui/input.tsx";
import { sideHeadingClass } from "../ui/woven.ts";
import { ActivityPanel } from "./activity-panel.tsx";
import { AgentCard, type CardProps } from "./agent-card.tsx";
import { AgentProfilePanel } from "./agent-profile-panel.tsx";
import { type Availability, filterAgents } from "./filter.ts";
import { NewAgentButton } from "./new-agent-button.tsx";
import { useAgents } from "./queries.ts";
import { inScope, type Scope, workspaceFor } from "./scope.ts";
import { ScopeTabs } from "./scope-tabs.tsx";

const availabilityOptions = [
  { value: "all", label: "list.filters.all" },
  { value: "available", label: "list.filters.available" },
  { value: "busy", label: "list.filters.busy" },
] as const;

function AvailabilityFilters({
  value,
  onChange,
}: {
  value: Availability;
  onChange: (value: Availability) => void;
}) {
  const { t } = useTranslation("agents");
  return (
    // biome-ignore lint/a11y/useSemanticElements: these filter buttons are not a form fieldset.
    <div role="group" aria-label={t("list.filterLabel")} className="seg">
      {availabilityOptions.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={value === option.value}
          className={value === option.value ? "on" : undefined}
          onClick={() => onChange(option.value)}
        >
          {t(option.label)}
        </button>
      ))}
    </div>
  );
}

function useSendAgentDm() {
  const { t } = useTranslation("agents");
  const [error, setError] = useState<string>();
  const openDm = useOpenDm();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function sendDm(agent: AgentSummary) {
    setError(undefined);
    try {
      const result = await openDm.mutateAsync(agent.id);
      await queryClient.invalidateQueries({ queryKey: ["dms"] });
      await navigate({
        to: "/w/$workspaceId/t/$threadId",
        params: { workspaceId: agent.workspaceId, threadId: result.threadId },
      });
    } catch (failure) {
      setError(
        failure instanceof ApiError ? failure.message : t("list.dmError"),
      );
    }
  }

  return { error, pending: openDm.isPending, sendDm };
}

type Results = {
  pending: boolean;
  failed: boolean;
  total: number;
  visible: AgentSummary[];
  card: (agent: AgentSummary) => Omit<CardProps, "agent">;
};

function AgentResults({ pending, failed, total, visible, card }: Results) {
  const { t } = useTranslation(["agents", "common"]);
  if (pending) {
    return <p className="t3 text-sm">{t("common:loading")}</p>;
  }
  if (failed) {
    return (
      <p role="alert" className="text-sm text-danger">
        {t("list.loadError")}
      </p>
    );
  }
  if (total === 0) {
    return <p className="t3 text-sm">{t("list.empty")}</p>;
  }
  if (visible.length === 0) {
    return <p className="t3 text-sm">{t("list.noMatch")}</p>;
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className={sideHeadingClass}>
        {t("list.count", { count: visible.length })}
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-5">
        {visible.map((agent) => (
          <AgentCard key={agent.id} agent={agent} {...card(agent)} />
        ))}
      </ul>
    </section>
  );
}

function Toolbar({
  query,
  onQuery,
  availability,
  onAvailability,
}: {
  query: string;
  onQuery: (query: string) => void;
  availability: Availability;
  onAvailability: (value: Availability) => void;
}) {
  const { t } = useTranslation("agents");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Input
        type="search"
        value={query}
        placeholder={t("list.search")}
        aria-label={t("list.search")}
        onChange={(event) => onQuery(event.target.value)}
        className="min-w-48 flex-1 md:max-w-60"
      />
      <AvailabilityFilters value={availability} onChange={onAvailability} />
    </div>
  );
}

/** The top of the home: how many are online, and the one way to add an agent. */
function Banner({
  online,
  scope,
  workspaces,
}: {
  online: number;
  scope: Scope;
  workspaces: { id: string; name: string }[];
}) {
  const { t } = useTranslation("agents");
  return (
    <header className="flex flex-none items-center gap-3 px-6 pt-7">
      <h1 className="h1">{t("list.title")}</h1>
      <p className="t3 mr-auto text-[13px]">
        {t("list.online", { count: online })}
      </p>
      <NewAgentButton
        workspaces={workspaces}
        target={workspaceFor(scope, workspaces)}
      />
    </header>
  );
}

type SideProps = {
  selected: AgentSummary | undefined;
  all: AgentSummary[];
  dms: ReturnType<typeof useDms>["data"] extends infer D
    ? D extends { dms: infer L }
      ? L
      : never
    : never;
  statuses: ReturnType<typeof useAgentStatuses>;
  nameOf: (workspaceId: string) => string;
  pending: boolean;
  onSendDm: (agent: AgentSummary) => void;
  onClose: () => void;
};

/** At the right: the chosen agent's profile, else what is going on among them. */
function SidePanel(props: SideProps) {
  const { selected, all, dms, statuses, nameOf, pending, onSendDm } = props;
  return (
    <aside className="hidden min-h-0 flex-col gap-4 overflow-auto border-l border-line bg-panel p-4 lg:flex">
      {selected === undefined ? (
        <ActivityPanel
          agents={all}
          dms={dms}
          statuses={statuses}
          onSendDm={onSendDm}
        />
      ) : (
        <AgentProfilePanel
          agent={selected}
          workspaceName={nameOf(selected.workspaceId)}
          pending={pending}
          onSendDm={onSendDm}
          onClose={props.onClose}
        />
      )}
    </aside>
  );
}

/** The home behind the logo: every agent, and what is going on among them. */
export function AgentsPage() {
  const agents = useAgents();
  const dms = useDms().data?.dms ?? [];
  const statuses = useAgentStatuses();
  const workspaces = useMe().data?.workspaces ?? [];
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState<Availability>("all");
  const [scope, setScope] = useState<Scope>("all");
  const [selectedId, setSelectedId] = useState<string>();
  const { error, pending, sendDm } = useSendAgentDm();
  const nameOf = (id: string) =>
    workspaces.find((w) => w.id === id)?.name ?? "";
  const all = agents.data?.agents ?? [];
  const inScopeAll = all.filter((agent) => inScope(agent, scope));
  const selected = all.find((agent) => agent.id === selectedId);
  const send = (agent: AgentSummary) => void sendDm(agent);
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <Banner
        online={all.filter((a) => statuses?.[a.id] !== "offline").length}
        scope={scope}
        workspaces={workspaces}
      />
      <ScopeTabs
        scope={scope}
        onChange={setScope}
        workspaces={workspaces}
        agents={all}
      />
      <div className="min-h-0 flex-1 overflow-auto lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:overflow-hidden">
        <div className="flex min-w-0 flex-col gap-4 p-4 lg:overflow-auto lg:p-6">
          <Toolbar
            query={query}
            onQuery={setQuery}
            availability={availability}
            onAvailability={setAvailability}
          />
          {error === undefined ? null : (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <AgentResults
            pending={agents.isPending}
            failed={agents.isError}
            total={inScopeAll.length}
            visible={filterAgents(inScopeAll, query, availability)}
            card={(agent) => ({
              status: statuses?.[agent.id],
              workspaceName: nameOf(agent.workspaceId),
              selected: agent.id === selectedId,
              onSelect: (chosen) => setSelectedId(chosen.id),
              onSendDm: send,
              pending,
            })}
          />
        </div>
        <SidePanel
          selected={selected}
          all={all}
          dms={dms}
          statuses={statuses}
          nameOf={nameOf}
          pending={pending}
          onSendDm={send}
          onClose={() => setSelectedId(undefined)}
        />
      </div>
    </section>
  );
}
