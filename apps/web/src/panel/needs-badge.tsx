import { useFollowUps } from "../dms/follow-up-queries.ts";
import { usePersonQuestions } from "../people/people-queries.ts";
import { usePanel } from "./queries.ts";

/** How many requests wait for an answer, space by space. */
export function useNeedsBySpace(): Record<string, number> {
  const total: Record<string, number> = {};
  const needs = usePanel().data?.needs ?? [];
  for (const need of needs) {
    total[need.workspaceId] = (total[need.workspaceId] ?? 0) + 1;
  }
  return total;
}

export function useTodayRequests(workspaceId: string) {
  const panel = usePanel();
  const followUps = useFollowUps(workspaceId);
  const questions = usePersonQuestions(workspaceId);
  const needs = (panel.data?.needs ?? []).filter(
    (need) => need.workspaceId === workspaceId,
  );
  const waiting =
    needs.length +
    (followUps.data?.length ?? 0) +
    (questions.data?.length ?? 0);
  return { panel, followUps, questions, needs, waiting };
}
