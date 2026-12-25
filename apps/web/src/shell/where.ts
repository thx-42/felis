import type { AgentSummary, Dm } from "@felis/shared";
import { useParams, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAgents } from "../agents/queries.ts";
import { useDms } from "../dms/queries.ts";
import { useMe } from "../onboarding/queries.ts";
import { useSpace } from "../space/queries.ts";

const lastKey = "felis.lastSpace";

/**
 * The space around a private conversation: the one it was opened from when the agent is there
 * too, else the agent's own.
 */
export function spaceAround(
  dm: Pick<Dm, "workspaceId">,
  agent: Pick<AgentSummary, "personal"> | undefined,
  last: string | null,
  own: string | undefined,
  spaces: readonly string[],
): string {
  if (last !== null && (last === own || spaces.includes(last))) {
    if (agent?.personal || last === own) return last;
  }
  return dm.workspaceId;
}

/** Where one is: the space whose column shows, and the conversation on screen. */
export function useWhere(): {
  workspaceId: string | undefined;
  threadId: string | undefined;
} {
  const params = useParams({ strict: false });
  const agents = useAgents().data?.agents ?? [];
  const dms = useDms().data?.dms ?? [];
  const spaces = (useMe().data?.workspaces ?? []).map(({ id }) => id);
  const own = useSpace()?.id;
  const threadId = params.threadId;
  const dm = dms.find((entry) =>
    entry.threads.some((thread) => thread.id === threadId),
  );
  const last = sessionStorage.getItem(lastKey);
  // One's own settings and agents show beside the space one came from.
  const aside = useRouterState({
    select: ({ location }) => /^\/(settings|agents)\b/.test(location.pathname),
  });
  const workspaceId =
    dm === undefined
      ? (params.workspaceId ??
        (aside && last !== null && spaces.includes(last) ? last : own) ??
        spaces[0])
      : spaceAround(
          dm,
          agents.find(({ id }) => id === dm.agentId),
          last,
          own,
          spaces,
        );
  // A thread whose kind is not known yet says nothing of where one was.
  const settled = threadId === undefined || dms.length > 0;
  useEffect(() => {
    if (settled && workspaceId !== undefined)
      sessionStorage.setItem(lastKey, workspaceId);
  }, [settled, workspaceId]);
  return { workspaceId, threadId };
}
