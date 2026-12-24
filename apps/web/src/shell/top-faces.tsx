import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { AgentLink, isOpen } from "../dms/agent-link.tsx";
import type { DmEntry } from "../dms/dm-list.ts";
import { UnreadDot } from "../dms/unread-dot.tsx";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { Pix } from "../kit/bits.tsx";
import { cn } from "../lib/cn.ts";
import { AgentsSheet } from "./agents-sheet.tsx";
import { Face } from "./faces.tsx";

const shownFaces = 4;

const rank = ({ dm, agent }: DmEntry) =>
  (dm?.unread ?? 0) > 0 && !dm?.muted ? 2 : agent.busy ? 1 : 0;

/** One's own agent, then those with something new, then those at work. */
export function facesFirst(
  mine: DmEntry | undefined,
  others: readonly DmEntry[],
): DmEntry[] {
  return [
    ...(mine ? [mine] : []),
    ...[...others].sort((a, b) => rank(b) - rank(a)),
  ];
}

/** The four faces that matter, whoever is on screen always among them. */
function topFaces(
  entries: readonly DmEntry[],
  threadId: string | undefined,
): DmEntry[] {
  const top = entries.slice(0, shownFaces);
  const open = entries.find((entry) => isOpen(entry, threadId));
  return open === undefined || top.includes(open)
    ? top
    : [...top.slice(0, shownFaces - 1), open];
}

/** The last place of the row: the agents it could not show, or a new one. */
function LastFace({
  hidden,
  workspaceId,
}: {
  hidden: number;
  workspaceId: string;
}) {
  const { t } = useTranslation("shell");
  const [all, setAll] = useState(false);
  const newAgent = useNewAgent();
  const more = hidden > 0;
  return (
    <>
      <button
        type="button"
        className="m-fac"
        aria-label={t(more ? "agents.title" : "agents.new")}
        title={t(more ? "agents.title" : "agents.new")}
        onClick={() => (more ? setAll(true) : newAgent(workspaceId))}
      >
        <span className="m-more">{more ? `+${hidden}` : "+"}</span>
        <span>{t(more ? "agents.all" : "agents.add")}</span>
      </button>
      {all ? (
        <AgentsSheet workspaceId={workspaceId} onClose={() => setAll(false)} />
      ) : null}
    </>
  );
}

/** A row of faces over the rooms: however many agents, the rooms stay in sight. */
export function TopFaces({
  workspaceId,
  threadId,
}: {
  workspaceId: string;
  threadId: string | undefined;
}) {
  const { mine, others } = useSpaceAgents(workspaceId);
  const entries = facesFirst(mine, others);
  const top = topFaces(entries, threadId);
  return (
    <div className="m-facs">
      {top.map((entry) => (
        <AgentLink
          key={entry.agent.id}
          entry={entry}
          threadId={threadId}
          tour={entry === mine ? "dm" : undefined}
          className={cn("m-fac", isOpen(entry, threadId) && "m-on")}
        >
          <Face who={entry.agent} />
          <UnreadDot count={entry.dm?.muted ? 0 : (entry.dm?.unread ?? 0)} />
          {entry.agent.busy ? <Pix /> : null}
          <span>{entry.agent.name}</span>
        </AgentLink>
      ))}
      <LastFace
        hidden={entries.length - top.length}
        workspaceId={workspaceId}
      />
    </div>
  );
}
