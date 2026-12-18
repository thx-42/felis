import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { toneOf, worstItems } from "./format.ts";
import { useHealth } from "./queries.ts";
import "./status.css";

const warnIcon = "M12 4l9 16H3zM12 10v4M12 17h.01";
const chevron = "M9 6l6 6-6 6";
const onStatus = /^\/w\/[^/]+\/status$/;

/** The phone's problem strip, across the top (the rail is hidden there); not on the status page itself. */
export function StatusBanner({
  workspaceId,
}: {
  workspaceId: string | undefined;
}) {
  const { t } = useTranslation("status");
  const health = useHealth(workspaceId);
  const here = useRouterState({ select: (state) => state.location.pathname });
  const items = health.data?.items ?? [];
  const tone = toneOf(items);
  const problems = worstItems(items);
  const hidden = onStatus.test(here) || problems.length === 0;
  if (workspaceId === undefined || tone === "ok" || hidden) {
    return null;
  }
  const title = t(
    tone === "err" ? "alert.summary.errors" : "alert.summary.warnings",
    { count: problems.length },
  );
  return (
    <Link
      to="/w/$workspaceId/status"
      params={{ workspaceId }}
      role="status"
      data-tone={tone}
      className={cn("status-banner", tone === "warn" && "warn")}
    >
      <LineIcon d={warnIcon} className="size-[18px] shrink-0" />
      <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      <span className="shrink-0 text-[13px]">{t("alert.see")}</span>
      <LineIcon d={chevron} className="size-4 shrink-0" />
    </Link>
  );
}
