import { useTranslation } from "react-i18next";
import { GroupHead, useFolded } from "../app-views/room-category.tsx";
import { useNewAgent } from "../birth/new-agent.tsx";
import { AgentRow } from "../dms/agent-row.tsx";
import type { DmEntry } from "../dms/dm-list.ts";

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
  const { t } = useTranslation(["shell", "rooms"]);
  const [folded, fold] = useFolded("private");
  const newAgent = useNewAgent();
  return (
    <>
      <div className="m-cat">
        <GroupHead
          name={t("shell:mine.privately")}
          folded={folded}
          addLabel={t("rooms:createMenu.agent")}
          onFold={fold}
          onAdd={() => newAgent(workspaceId)}
        />
      </div>
      {folded ? null : (
        <div className="m-talks">
          {entries.map((entry) => (
            <AgentRow key={entry.agent.id} entry={entry} threadId={threadId} />
          ))}
        </div>
      )}
    </>
  );
}
