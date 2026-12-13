import type { AgentAppearance } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AddWorkspace } from "../app-views/add-workspace.tsx";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { type UnreadAgentEntry, UnreadStack } from "../dms/unread-stack.tsx";
import { cn } from "../lib/cn.ts";
import { WorkspaceFace } from "../ui/workspace-face.tsx";

export type RailWorkspace = {
  id: string;
  name: string;
  icon?: string;
  /** The workspace's hue, faded behind its letter (D-146). */
  color?: string;
  cat?: AgentAppearance | null;
  avatarUrl?: string | null;
};

/** A line icon of the rail, 24×24 at 1.7 (D-147). */
function LineIcon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const messagesIcon =
  "M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z";
const agentsIcon =
  "M5 10V4.5l3.5 3h7L19 4.5V10M5 10a7 7 0 0 0 14 0M9.5 12.5h.01M14.5 12.5h.01";
const settingsIcon =
  "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z";

const tileClass =
  "relative grid size-[42px] place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

function IconLink({
  to,
  label,
  current,
  children,
}: {
  to: "/messages" | "/agents";
  label: string;
  current?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      aria-label={label}
      title={label}
      aria-current={current ? "page" : undefined}
      className={cn(
        tileClass,
        "text-ink-2 hover:bg-hover hover:text-ink",
        current && "bg-hover text-ink",
      )}
    >
      {children}
    </Link>
  );
}

/** A workspace's tile: its colour dissolving from the top, ringed when one is there. */
function WorkspaceTile({
  workspace,
  active,
  unread,
}: {
  workspace: RailWorkspace;
  active: boolean;
  unread: number;
}) {
  const color = workspace.color ?? "var(--accent)";
  return (
    <span className="group relative flex">
      <Link
        to="/w/$workspaceId"
        params={{ workspaceId: workspace.id }}
        aria-label={workspace.name}
        aria-current={active ? "page" : undefined}
        style={{ "--ws": color } as CSSProperties}
        className={cn(
          tileClass,
          "overflow-hidden bg-raised hover:bg-hover",
          active && "shadow-[inset_0_0_0_1.5px_var(--ws)]",
        )}
      >
        <span
          aria-hidden="true"
          className="fade fade-down o-40 h-[42px] [--fade:var(--ws)]"
        />
        {/* Fills the tile: a photo, a cat or an emoji covers it. */}
        <span
          className={cn(
            "absolute inset-0 grid place-items-center text-[15px] font-semibold",
            active ? "text-ink" : "text-ink-2",
          )}
        >
          <WorkspaceFace workspace={workspace} />
        </span>
        <span className="absolute -right-0.5 -top-0.5">
          <UnreadBadge count={unread} />
        </span>
      </Link>
      <span
        aria-hidden="true"
        className="pop pointer-events-none invisible absolute left-full top-1/2 z-30 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-semibold text-ink group-hover:visible group-has-[:focus-visible]:visible"
      >
        {workspace.name}
      </span>
    </span>
  );
}

export function Rail({
  workspaces,
  activeWorkspaceId,
  inMessages = false,
  inAgents = false,
  unreadByWorkspace = {},
  unreadAgents = [],
  account,
}: {
  workspaces: readonly RailWorkspace[];
  activeWorkspaceId?: string;
  /** In the private messages, which are in no workspace. */
  inMessages?: boolean;
  /** On the list of one's agents. */
  inAgents?: boolean;
  unreadByWorkspace?: Readonly<Record<string, number>>;
  unreadAgents?: readonly UnreadAgentEntry[];
  /** Oneself, at the bottom: photo and status. */
  account?: ReactNode;
}) {
  const { t } = useTranslation("shell");
  return (
    <nav
      aria-label={t("rail.workspaces")}
      className="flex h-full flex-col items-center gap-2.5 border-r border-line bg-panel py-3.5"
    >
      <IconLink to="/messages" label={t("rail.messages")} current={inMessages}>
        <LineIcon d={messagesIcon} />
      </IconLink>
      <span aria-hidden="true" className="my-0.5 h-px w-6 bg-line" />
      <UnreadStack entries={unreadAgents} />
      {unreadAgents.length === 0 ? null : (
        <span aria-hidden="true" className="my-0.5 h-px w-6 bg-line" />
      )}
      {workspaces.map((workspace) => (
        <WorkspaceTile
          key={workspace.id}
          workspace={workspace}
          active={workspace.id === activeWorkspaceId}
          unread={unreadByWorkspace[workspace.id] ?? 0}
        />
      ))}
      <AddWorkspace
        className={cn(
          tileClass,
          "border border-dashed border-line-2 text-ink-3 hover:bg-hover hover:text-ink",
        )}
      />
      <span className="flex-1" />
      <IconLink to="/agents" label={t("rail.agents")} current={inAgents}>
        <LineIcon d={agentsIcon} />
      </IconLink>
      <Link
        to="/settings"
        search={{}}
        aria-label={t("user.settings")}
        title={t("user.settings")}
        className={cn(tileClass, "text-ink-2 hover:bg-hover hover:text-ink")}
      >
        <LineIcon d={settingsIcon} />
      </Link>
      {account}
    </nav>
  );
}
