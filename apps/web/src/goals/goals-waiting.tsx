import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useGoals } from "./goal-queries.ts";

/** How many goals wait for the reader; nothing when none does. */
export function GoalsWaiting({
  workspaceId,
  className,
}: {
  workspaceId: string;
  className?: string;
}) {
  const { t } = useTranslation("goals");
  const goals = useGoals(workspaceId, 15_000).data?.goals ?? [];
  const count = goals.filter((one) => one.needsYou).length;
  if (count === 0) return null;
  return (
    <span
      role="status"
      aria-label={t("waiting", { count })}
      className={cn(
        "num inline-flex h-[18px] min-w-[18px] flex-none items-center justify-center rounded-full bg-warn px-[5px] text-[11px] font-semibold text-bg",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
