import type { AgentSummary, Dm, MemberStatus } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { AgentCat, CatAvatar } from "../avatar/cat-avatar.tsx";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { useStatusLabel, WithStatus } from "../presence/status-dot.tsx";
import { sideHeadingClass } from "../ui/woven.ts";

const busy: ReadonlySet<MemberStatus> = new Set([
  "working",
  "computing",
  "waiting",
  "reviewing",
]);

function Line({
  agent,
  status,
  unread,
  onSendDm,
}: {
  agent: AgentSummary;
  status: MemberStatus | undefined;
  unread: number;
  onSendDm: (agent: AgentSummary) => void;
}) {
  const label = useStatusLabel();
  return (
    <li>
      <button
        type="button"
        onClick={() => onSendDm(agent)}
        className="row w-full p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <WithStatus status={status}>
          <AgentCat agent={agent} size={32} writing={status === "working"} />
        </WithStatus>
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-sm font-semibold">{agent.name}</span>
          <span className="t3 truncate text-xs">
            {status === undefined ? `@${agent.handle}` : label(status)}
          </span>
        </span>
        <UnreadBadge count={unread} />
      </button>
    </li>
  );
}

/** What deserves a look right now: agents at work, and replies left unread. */
export function ActivityPanel({
  agents,
  dms,
  statuses,
  onSendDm,
}: {
  agents: readonly AgentSummary[];
  dms: readonly Dm[];
  statuses: Record<string, MemberStatus> | undefined;
  onSendDm: (agent: AgentSummary) => void;
}) {
  const { t } = useTranslation("agents");
  const unread = (id: string) =>
    dms.find((dm) => dm.agentId === id)?.unread ?? 0;
  const active = agents.filter((agent) => {
    const status = statuses?.[agent.id];
    return unread(agent.id) > 0 || (status !== undefined && busy.has(status));
  });
  return (
    <div className="flex flex-col gap-3">
      <h2 className={sideHeadingClass}>{t("activity.title")}</h2>
      {active.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-4 text-center">
          <CatAvatar seed="asleep" kind="agent" size={72} />
          <p className="text-sm font-semibold">{t("activity.quiet")}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {active.map((agent) => (
            <Line
              key={agent.id}
              agent={agent}
              status={statuses?.[agent.id]}
              unread={unread(agent.id)}
              onSendDm={onSendDm}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
