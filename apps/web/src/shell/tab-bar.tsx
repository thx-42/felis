import { Link } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { GoalsWaiting } from "../goals/goals-waiting.tsx";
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
  workspaceId,
}: {
  messagesUnread?: number;
  workspaceId?: string | undefined;
}) {
  const own = useSpace()?.id;
  const target = workspaceId ?? own;

  const { t } = useTranslation(["shell", "rooms"]);
  return (
    <nav
      aria-label={t("tabs.label")}
      className="grid auto-cols-fr grid-flow-col border-t border-line bg-panel"
    >
      {TABS.map((tab) => (
        <Fragment key={tab.to}>
          {tab.label === "me" && target ? (
            <Link
              to="/w/$workspaceId/tasks"
              params={{ workspaceId: target }}
              className="relative flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium text-ink-3 aria-[current=page]:text-ink"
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
            className="relative flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium text-ink-3 transition-colors hover:text-ink"
            activeProps={{
              className: "text-ink",
              "aria-current": "page",
            }}
          >
            {tab.icon}
            {tab.to === "/messages" ? (
              <span className="absolute right-2 top-1">
                <UnreadBadge count={messagesUnread} />
              </span>
            ) : null}
            {t(`tabs.${tab.label}`)}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}
