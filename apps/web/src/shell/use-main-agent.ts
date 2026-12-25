import { useAgents } from "../agents/queries.ts";
import { dmEntries } from "../dms/dm-list.ts";
import { useDms } from "../dms/queries.ts";
import { useMainAgentId } from "./main-agent.ts";

/** The agent in the middle of the phone's bar, with its conversation. */
export function useMainAgent() {
  const chosen = useMainAgentId();
  const entries = dmEntries(
    useAgents().data?.agents ?? [],
    useDms().data?.dms ?? [],
  );
  return (
    entries.find(({ agent }) => agent.id === chosen) ??
    entries.find(({ agent }) => agent.personal) ??
    entries[0]
  );
}
