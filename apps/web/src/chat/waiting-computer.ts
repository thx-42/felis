import { useQueries } from "@tanstack/react-query";
import { computerQuery } from "../computer/queries.ts";

/** The agents among these that are waiting for a free computer. */
export function useWaitingForComputer(
  agentIds: readonly string[],
): Set<string> {
  const queries = useQueries({
    queries: agentIds.map((agentId) => ({
      ...computerQuery(agentId),
      // The line moves while the screen stays open.
      refetchInterval: 10_000,
    })),
  });
  const waiting = new Set<string>();
  queries.forEach((query, index) => {
    const agentId = agentIds[index];
    if (agentId !== undefined && query.data?.seat?.state === "waiting") {
      waiting.add(agentId);
    }
  });
  return waiting;
}
