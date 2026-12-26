import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AgentLink } from "../dms/agent-link.tsx";
import { UnreadDot } from "../dms/unread-dot.tsx";
import { Icon, type IconName } from "../kit/icon.tsx";
import { useTodayRequests } from "../panel/needs-badge.tsx";
import { Face } from "./faces.tsx";
import { toolAt } from "./tools.ts";
import { useMainAgent } from "./use-main-agent.ts";

type Place = "messages" | "today" | "library" | "tools";

/** Which of the four places the page on screen belongs to; none for the settings. */
export function placeOf(pathname: string): Place | undefined {
  if (/^(\/w\/[^/]+)?\/(settings|account)(\/|$)/.test(pathname))
    return undefined;
  if (/^\/w\/[^/]+\/today$/.test(pathname)) return "today";
  const tool = toolAt(pathname);
  if (tool === "library") return "library";
  if (tool !== undefined || /^\/w\/[^/]+\/(tools|status)$/.test(pathname))
    return "tools";
  return "messages";
}

function Count({ count }: { count: number }) {
  return count > 0 ? (
    <span className="m-n">{count > 99 ? "99+" : count}</span>
  ) : null;
}

function MainAgent() {
  const { t } = useTranslation("shell");
  const main = useMainAgent();
  if (main === undefined) return <span className="m-mnd" />;
  return (
    <AgentLink
      entry={main}
      className="m-mnd"
      tour="dm"
      label={t("dock.main", { name: main.agent.name })}
    >
      <Face who={main.agent} />
      <UnreadDot count={main.dm?.unread ?? 0} />
    </AgentLink>
  );
}

const places = [
  { key: "messages", icon: "msg", to: "/w/$workspaceId" },
  { key: "today", icon: "sun", to: "/w/$workspaceId/today" },
  { key: "library", icon: "file", to: "/w/$workspaceId/library" },
  { key: "tools", icon: "all", to: "/w/$workspaceId/tools" },
] as const satisfies readonly { key: Place; icon: IconName; to: string }[];

/** The phone's bar: four places, and one's agent in the middle. */
export function Dock({
  workspaceId,
  unread,
}: {
  workspaceId: string;
  /** Conversations with something unread in this space. */
  unread: number;
}) {
  const { t } = useTranslation("shell");
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const needs = useTodayRequests(workspaceId).waiting;
  const here = placeOf(pathname);
  const count = { messages: unread, today: needs, library: 0, tools: 0 };
  return (
    <nav className="m-dock" data-dock aria-label={t("tabs.label")}>
      {places.map(({ key, icon, to }) => (
        <span key={key} className="contents">
          {key === "library" ? <MainAgent /> : null}
          <Link
            to={to}
            params={{ workspaceId }}
            className={here === key ? "m-on" : undefined}
            aria-current={here === key ? "page" : undefined}
          >
            <Icon name={icon} />
            {t(`dock.${key}`)}
            <Count count={count[key]} />
          </Link>
        </span>
      ))}
    </nav>
  );
}
