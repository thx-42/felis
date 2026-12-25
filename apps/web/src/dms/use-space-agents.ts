import { useAgents } from "../agents/queries.ts";
import { useSidebar } from "../app-views/queries.ts";
import { useSpace } from "../space/queries.ts";
import { type DmEntry, dmEntries } from "./dm-list.ts";
import { useDms } from "./queries.ts";

/** One's own agent, then those of a space (all of them in one's own space). */
export function useSpaceAgents(workspaceId: string | undefined): {
  mine: DmEntry | undefined;
  others: DmEntry[];
} {
  const own = useSpace()?.id;
  const shared = workspaceId !== undefined && workspaceId !== own;
  const sidebar = useSidebar(shared ? workspaceId : undefined).data;
  const agents = useAgents().data?.agents ?? [];
  const dms = useDms().data?.dms ?? [];
  const here = new Set(sidebar?.members.map((member) => member.agentId));
  const entries = dmEntries(agents, dms);
  return {
    mine: entries.find(({ agent }) => agent.personal),
    others: entries.filter(
      ({ agent }) =>
        !agent.personal &&
        (!shared || here.has(agent.id) || agent.workspaceId === workspaceId),
    ),
  };
}
