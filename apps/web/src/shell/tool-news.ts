import { useTranslation } from "react-i18next";
import { useAgenda } from "../agenda/queries.ts";
import { useArtifacts } from "../artifacts/queries.ts";
import { useSpaceAgents } from "../dms/use-space-agents.ts";
import { useGoals } from "../goals/goal-queries.ts";
import { useWorkflows } from "../workflows/queries.ts";
import type { ToolKey } from "./tools.ts";

function dayBounds(now = new Date()): [Date, Date] {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return [from, to];
}

/** Under a tool's name, what is in it now: « 2 today », « 3 active ». */
export function useToolNews(
  workspaceId: string,
): Partial<Record<ToolKey, string>> {
  const { t } = useTranslation("shell");
  const goals = useGoals(workspaceId, 60_000).data?.goals ?? [];
  const waiting = goals.filter(({ needsYou }) => needsYou).length;
  const agents = useSpaceAgents(workspaceId);
  const counts = {
    agenda: useAgenda(workspaceId, ...dayBounds()).data?.items.length,
    tasks: waiting,
    workflows: useWorkflows(workspaceId).data?.workflows.filter(
      ({ active }) => active,
    ).length,
    org: agents.others.length + (agents.mine === undefined ? 0 : 1),
    artifacts: useArtifacts(workspaceId).data?.artifacts.length,
  };
  return Object.fromEntries(
    Object.entries(counts).flatMap(([key, count]) =>
      count
        ? [[key, t(`tools.${key as keyof typeof counts}.news`, { count })]]
        : [],
    ),
  );
}
