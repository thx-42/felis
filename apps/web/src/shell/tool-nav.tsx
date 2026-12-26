import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { useTodayRequests } from "../panel/needs-badge.tsx";
import { useSpace } from "../space/queries.ts";
import { usePinnedTools } from "./pinned-tools.ts";
import { toolAt, toolsOf } from "./tools.ts";

function Today({ workspaceId, here }: { workspaceId: string; here: boolean }) {
  const { t } = useTranslation("shell");
  const needs = useTodayRequests(workspaceId).waiting;
  return (
    <Link
      to="/w/$workspaceId/today"
      params={{ workspaceId }}
      className={cn("m-nav m-w", here && "m-on")}
      aria-current={here ? "page" : undefined}
    >
      <Icon name="sun" />
      {t("dock.today")}
      {needs > 0 ? <span className="m-n">{needs}</span> : null}
    </Link>
  );
}

/** The day, then the tools of the space in two columns. */
export function ToolNav({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("shell");
  const pinned = usePinnedTools();
  const own = useSpace()?.id === workspaceId;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const here = toolAt(pathname);
  const offered = toolsOf(own);
  const shown = offered.filter(({ key }) => pinned.includes(key));
  const onAll =
    pathname.endsWith("/tools") ||
    (here !== undefined && !pinned.includes(here));
  return (
    <nav aria-label={t("tools.title")} data-tour="tools">
      <Today workspaceId={workspaceId} here={pathname.endsWith("/today")} />
      <div className="m-grid">
        {shown.map(({ key, icon, to }) => (
          <Link
            key={key}
            to={to}
            params={{ workspaceId }}
            data-tour={key === "org" ? "team" : undefined}
            className={cn("m-nav", here === key && "m-on")}
            aria-current={here === key ? "page" : undefined}
          >
            <Icon name={icon} />
            <span className="min-w-0 truncate">{t(`tools.${key}.name`)}</span>
            {key === "tasks" ? (
              <GoalsWaiting workspaceId={workspaceId} className="ml-auto" />
            ) : null}
          </Link>
        ))}
        <Link
          to="/w/$workspaceId/tools"
          params={{ workspaceId }}
          className={cn("m-nav", onAll && "m-on")}
          aria-current={onAll ? "page" : undefined}
        >
          <Icon name="all" />
          <span className="min-w-0 truncate">{t("tools.all")}</span>
        </Link>
      </div>
    </nav>
  );
}
