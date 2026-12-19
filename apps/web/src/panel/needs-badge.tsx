import { useTranslation } from "react-i18next";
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

/** Yellow, as everywhere someone waits for you; blue counts what is unread. */
export function NeedsBadge({ count }: { count: number }) {
  const { t } = useTranslation("dms");
  if (count <= 0) return null;
  return (
    <span
      role="status"
      aria-label={t("waiting", { count })}
      className="num inline-flex h-[17px] min-w-[17px] flex-none items-center justify-center rounded-full bg-warn px-1 text-[10px] font-semibold text-bg"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
