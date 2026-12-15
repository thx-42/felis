import type { AgentSummary } from "@felis/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { DiscardButton } from "../birth/discard-button.tsx";
import { useComputer } from "../computer/queries.ts";
import { ScreenPanel } from "../computer/screen-panel.tsx";
import { ModelLine } from "../models/model-line.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useAgentStatuses } from "../presence/queries.ts";
import { useStatusLabel, WithStatus } from "../presence/status-dot.tsx";
import { Badge } from "../ui/badge.tsx";
import { Button } from "../ui/button.tsx";

function Identity({ agent }: { agent: AgentSummary }) {
  const { t } = useTranslation("dms");
  const status = useAgentStatuses()?.[agent.id];
  const label = useStatusLabel();
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <WithStatus status={status}>
        <CatAvatar
          seed={agent.handle}
          kind="agent"
          appearance={agent.appearance}
          size={80}
        />
      </WithStatus>
      <h2 className="flex items-center gap-1.5 text-lg font-bold">
        {agent.name}
        <Badge variant="agent" size="tag">
          {t("space.agent")}
        </Badge>
      </h2>
      <p className="mono text-xs text-ink-3">@{agent.handle}</p>
      {agent.personal ? <Badge>{t("space.personal")}</Badge> : null}
      {status === undefined ? null : <p className="text-sm">{label(status)}</p>}
      {agent.title ? (
        <p className="text-sm font-medium text-accent">{agent.title}</p>
      ) : null}
    </div>
  );
}

function Details({ agent }: { agent: AgentSummary }) {
  const { t } = useTranslation("dms");
  const workspace = useMe().data?.workspaces.find(
    (entry) => entry.id === agent.workspaceId,
  );
  return (
    <dl className="flex flex-col gap-3 border-t border-line pt-3 text-sm [&_dt]:text-xs [&_dt]:font-medium [&_dt]:text-ink-3">
      {agent.description === "" ? null : (
        <div>
          <dt>{t("space.about")}</dt>
          <dd>{agent.description}</dd>
        </div>
      )}
      <div>
        <dt>{t("space.model")}</dt>
        <dd>
          <ModelLine agent={agent} />
        </dd>
      </div>
      <div className="min-w-0">
        <dt>{t("space.workspace")}</dt>
        <dd
          className="truncate"
          title={agent.personal ? undefined : workspace?.name}
        >
          {agent.personal ? t("space.everywhere") : (workspace?.name ?? "")}
        </dd>
      </div>
    </dl>
  );
}

/** A birth left on the way: it can still be given up from its conversation. */
function Unfinished({ agentId }: { agentId: string }) {
  const { t } = useTranslation("birth");
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-raised p-3 text-sm">
      <p>{t("discard.unfinished")}</p>
      <DiscardButton
        agentId={agentId}
        onDiscarded={() => void navigate({ to: "/messages" })}
      />
    </div>
  );
}

/** Who one is talking to, at the right of a private conversation. */
export function DmProfile({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dms");
  const agent = useAgents().data?.agents.find((entry) => entry.id === agentId);
  const computer = useComputer(agentId).data;
  const [screen, setScreen] = useState(false);
  if (agent === undefined) return null;
  return (
    <div className="flex flex-col gap-4 p-4">
      <ProfileBanner url={agent.bannerUrl ?? null} hue={agent.appearance.hue} />
      <Identity agent={agent} />
      {agent.nascent ? <Unfinished agentId={agentId} /> : null}
      {computer?.enabled === true ? (
        <Button variant="secondary" onClick={() => setScreen(true)}>
          {t("space.screen")}
        </Button>
      ) : null}
      <Link
        to="/agents/$agentId"
        params={{ agentId }}
        className="btn max-md:min-h-[var(--touch)]"
      >
        {t("space.settings")}
      </Link>
      <Details agent={agent} />
      {screen ? (
        <ScreenPanel agentId={agentId} onClose={() => setScreen(false)} />
      ) : null}
    </div>
  );
}
