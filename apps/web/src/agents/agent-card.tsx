import type { AgentSummary, MemberStatus } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { ProfileBanner } from "../avatar/profile-banner.tsx";
import { cn } from "../lib/cn.ts";
import { ModelLabel } from "../models/model-label.tsx";
import { useStatusLabel } from "../presence/status-dot.tsx";
import { Button } from "../ui/button.tsx";

/** A band in the colour of the agent's own coat, dithered like the headers. */
export function CoatBand({ hue }: { hue: number }) {
  return (
    <ProfileBanner
      url={null}
      hue={hue}
      className="h-24 flex-none rounded-none border-0"
    />
  );
}

const dotClasses: Record<MemberStatus, string> = {
  online: "dot",
  idle: "dot warn",
  dnd: "dot err",
  offline: "dot off",
  working: "dot busy",
  computing: "dot busy",
  waiting: "dot warn",
  reviewing: "dot busy",
};

export type CardProps = {
  agent: AgentSummary;
  status: MemberStatus | undefined;
  workspaceName: string;
  selected: boolean;
  onSelect: (agent: AgentSummary) => void;
  onSendDm: (agent: AgentSummary) => void;
  pending: boolean;
};

function Who({ agent, status, workspaceName }: CardProps) {
  const { t } = useTranslation("agents");
  const label = useStatusLabel();
  const fallback = agent.busy ? t("list.busy") : t("list.available");
  return (
    <span className="relative -mt-10 flex min-w-0 flex-1 flex-col gap-1 px-5 pb-4">
      <span className="av av-cat av-xl shadow-[0_0_0_4px_var(--surface)]">
        <AgentCat agent={agent} size={56} />
      </span>
      <span className="mt-2 truncate text-lg font-semibold">{agent.name}</span>
      {agent.title === "" ? null : (
        <span className="t3 truncate text-[13px]">{agent.title}</span>
      )}
      <span className="t3 flex items-center gap-1.5 truncate font-mono text-xs">
        <span
          aria-hidden="true"
          data-status={status}
          className={dotClasses[status ?? "offline"]}
        />
        @{agent.handle} · {status === undefined ? fallback : label(status)}
      </span>
      <span className="t2 line-clamp-2 min-h-10 text-[13px]">
        {agent.description}
      </span>
      <span className="mt-2 flex flex-wrap items-center gap-1.5">
        <span
          className={cn("chip max-w-full min-w-0", agent.personal && "accent")}
          title={agent.personal ? t("list.personal") : workspaceName}
        >
          <span className="truncate">
            {agent.personal ? t("list.personal") : workspaceName}
          </span>
        </span>
        <ModelLabel model={agent.model} className="chip" />
      </span>
    </span>
  );
}

/** One agent's card: a click shows who it is, the button writes to it. */
export function AgentCard(props: CardProps) {
  const { t } = useTranslation("agents");
  const { agent, selected, onSelect, onSendDm, pending } = props;
  function selectOrFollow(event: MouseEvent<HTMLAnchorElement>) {
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    event.preventDefault();
    onSelect(agent);
  }
  return (
    <li
      className={cn(
        "card flex flex-col overflow-hidden transition-colors hover:border-line-2",
        selected && "border-line-2 bg-hover",
      )}
    >
      <Link
        to="/agents/$agentId"
        params={{ agentId: agent.id }}
        onClick={selectOrFollow}
        aria-current={selected ? "true" : undefined}
        className="flex flex-1 flex-col no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      >
        <CoatBand hue={agent.appearance.hue} />
        <Who {...props} />
      </Link>
      <div className="flex border-t border-line p-2">
        <Button
          variant="ghost"
          className="flex-1"
          disabled={pending}
          onClick={() => onSendDm(agent)}
        >
          {t("list.dm")}
        </Button>
      </div>
    </li>
  );
}
