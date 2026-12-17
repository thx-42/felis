import type { AgentSummary, Dm } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { UnreadBadge } from "./unread-badge.tsx";

export type UnreadAgentEntry = {
  agent: AgentSummary;
  workspaceId: string;
  threadId: string;
  unread: number;
};

/** One stack entry per agent with unread private messages. */
export function unreadAgentStack(
  dms: readonly Dm[],
  agents: readonly AgentSummary[],
): UnreadAgentEntry[] {
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const entries = new Map<string, UnreadAgentEntry>();
  for (const dm of dms) {
    if (dm.unread <= 0 || dm.muted) continue;
    const agent = byId.get(dm.agentId);
    if (agent === undefined) continue;
    const thread = dm.threads.find((candidate) => candidate.unread > 0);
    if (thread === undefined) continue;
    const existing = entries.get(agent.id);
    entries.set(agent.id, {
      agent,
      workspaceId: dm.workspaceId,
      threadId: existing?.threadId ?? thread.id,
      unread: (existing?.unread ?? 0) + dm.unread,
    });
  }
  return [...entries.values()];
}

export function UnreadStack({
  entries,
}: {
  entries: readonly UnreadAgentEntry[];
}) {
  const { t } = useTranslation("dms");
  if (entries.length === 0) return null;
  return (
    <ul
      aria-label={t("unreadStack.label")}
      className="flex flex-col items-center gap-2"
    >
      {entries.map((entry) => {
        const label = t("unreadStack.agent", { name: entry.agent.name });
        return (
          <li key={entry.agent.id} className="relative">
            <Link
              to="/w/$workspaceId/t/$threadId"
              params={{
                workspaceId: entry.workspaceId,
                threadId: entry.threadId,
              }}
              aria-label={label}
              title={label}
              className="block rounded-full ring-2 ring-transparent hover:ring-accent focus-visible:outline-none focus-visible:ring-accent"
            >
              <span className="grid size-[var(--touch)] place-items-center rounded-full border border-line bg-surface">
                <AgentCat agent={entry.agent} size={32} />
              </span>
              <span className="absolute -right-1 -top-1">
                <UnreadBadge count={entry.unread} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
