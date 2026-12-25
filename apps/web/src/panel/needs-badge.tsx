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
