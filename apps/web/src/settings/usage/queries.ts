import { type UsageRange, usageReportSchema } from "@felis/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.ts";

/** What a workspace's models used over a period, and what it is worth. */
export function useUsageReport(workspaceId: string, range: UsageRange) {
  return useQuery({
    queryKey: ["providers", workspaceId, "usage-report", range],
    queryFn: () =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/usage?range=${range}`,
        usageReportSchema,
      ),
    placeholderData: keepPreviousData,
  });
}
