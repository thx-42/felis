import { useTranslation } from "react-i18next";
import { GroupHead, useFolded } from "../app-views/room-category.tsx";
import { AgentRow } from "../dms/agent-row.tsx";
import type { DmEntry } from "../dms/dm-list.ts";
import { NewAgentRow } from "./new-agent-row.tsx";

/** In one's own space: the agents one talks with alone, from every space. */
export function PrivateTalks({
  workspaceId,
  entries,
  threadId,
}: {
  workspaceId: string;
  entries: readonly DmEntry[];
  threadId?: string | undefined;
}) {
  const { t } = useTranslation("shell");
  const [folded, fold] = useFolded("private");
  return (
    <>
      <div className="m-cat">
        <GroupHead name={t("mine.privately")} folded={folded} onFold={fold} />
      </div>
      {folded ? null : (
        <div className="m-talks">
          {entries.map((entry) => (
            <AgentRow key={entry.agent.id} entry={entry} threadId={threadId} />
          ))}
        </div>
      )}
      <NewAgentRow workspaceId={workspaceId} />
    </>
  );
}
