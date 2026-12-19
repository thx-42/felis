import { Link, useLocation } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
import { NeedsBadge } from "../panel/needs-badge.tsx";
import { useSpace } from "../space/queries.ts";
import { Glyph } from "./glyphs.tsx";

function RoomsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-6"
      aria-hidden="true"
    >
      <path d="M9.5 4l-2 16M16.5 4l-2 16M4.5 9h16M3.5 15h16" />
    </svg>
  );
}

function MessagesIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-6"
      aria-hidden="true"
    >
      <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" />
    </svg>
  );
}

function MeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-6"
      aria-hidden="true"
    >
      <path d="M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}

const tabClass =
  "relative flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium text-ink-2 transition-colors hover:bg-hover aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent";

const TABS: readonly {
  to: "/" | "/messages" | "/settings";
  label: "rooms" | "messages" | "me";
  icon: ReactNode;
}[] = [
  { to: "/", label: "rooms", icon: <RoomsIcon /> },
  { to: "/messages", label: "messages", icon: <MessagesIcon /> },
  { to: "/settings", label: "me", icon: <MeIcon /> },
];

export function TabBar({
  messagesUnread = 0,
  ownNeeds = 0,
  workspaceId,
}: {
  messagesUnread?: number;
  /** Waiting in one's own space, reached through the messages. */
  ownNeeds?: number;
  workspaceId?: string | undefined;
}) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const own = useSpace()?.id;
  const target = workspaceId ?? own;

  const { t } = useTranslation(["shell", "rooms"]);
  return (
    <nav
      aria-label={t("tabs.label")}
      className="grid auto-cols-fr grid-flow-col rounded-full border border-line-2 bg-surface/90 p-1 shadow-[0_6px_24px_rgba(0,0,0,0.18)] backdrop-blur-xl"
    >
      {TABS.map((tab) => (
        <Fragment key={tab.to}>
          {tab.label === "me" && target ? (
            <Link
              to="/w/$workspaceId/tasks"
              params={{ workspaceId: target }}
              className={tabClass}
            >
              <Glyph name="tasks" className="size-6" />
              {t("rooms:spaces.tasks")}
              <GoalsWaiting
                workspaceId={target}
                className="absolute right-2 top-1"
              />
            </Link>
          ) : null}
          <Link
            to={tab.to}
            className={tabClass}
            activeOptions={{ exact: tab.to === "/" }}
            aria-current={
              tab.to === "/" && pathname === `/w/${workspaceId}`
                ? "page"
                : undefined
            }
          >
            {tab.icon}
            {tab.to === "/messages" ? (
              <span className="absolute right-2 top-1">
                <UnreadBadge count={messagesUnread} />
              </span>
            ) : null}
            {tab.to === "/messages" ? (
              <span className="absolute left-2 top-1">
                <NeedsBadge count={ownNeeds} />
              </span>
            ) : null}
            {t(`tabs.${tab.label}`)}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}
