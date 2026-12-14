import type { AgentAppearance } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AddWorkspace } from "../app-views/add-workspace.tsx";
import { UnreadBadge } from "../dms/unread-badge.tsx";
import { type UnreadAgentEntry, UnreadStack } from "../dms/unread-stack.tsx";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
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

/** Opens a workspace once it is ready to show; `prepare` gets ahead of a click. */
export type WorkspaceOpener = {
  open: (workspaceId: string) => Promise<void>;
  prepare: (workspaceId: string) => Promise<unknown>;
};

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

/** A plain click, not one that asks for another tab or window. */
const plain = (event: MouseEvent) =>
  event.button === 0 &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** A workspace's tile: its colour dissolving from the top, ringed when one is there. */
function WorkspaceTile({
  workspace,
  active,
  unread,
  opener,
}: {
  workspace: RailWorkspace;
  active: boolean;
  unread: number;
  opener: WorkspaceOpener | undefined;
}) {
  const color = workspace.color ?? "var(--accent)";
  return (
    <span className="group relative flex">
      <Link
        to="/w/$workspaceId"
        params={{ workspaceId: workspace.id }}
        onPointerEnter={() => void opener?.prepare(workspace.id)}
        onClick={(event) => {
          if (opener === undefined || !plain(event)) return;
          event.preventDefault();
          void opener.open(workspace.id);
        }}
        aria-label={workspace.name}
        aria-current={active ? "page" : undefined}
        style={{ "--ws": color } as CSSProperties}
        className={cn(tileClass, "overflow-hidden bg-raised hover:bg-hover")}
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
        {active ? (
          // Named, so that it slides from a tile to the next (app.css).
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-md shadow-[inset_0_0_0_1.5px_var(--ws)] [view-transition-name:workspace-mark]"
          />
        ) : null}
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
  opener,
  update,
  account,
}: {
  workspaces: readonly RailWorkspace[];
  activeWorkspaceId?: string | undefined;
  /** In the private messages, which are in no workspace. */
  inMessages?: boolean;
  /** On the list of one's agents. */
  inAgents?: boolean;
  unreadByWorkspace?: Readonly<Record<string, number>>;
  unreadAgents?: readonly UnreadAgentEntry[];
  /** Without it, a tile is a plain link. */
  opener?: WorkspaceOpener;
  /** The version to install, where no sidebar shows it. */
  update?: ReactNode;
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
          opener={opener}
        />
      ))}
      <AddWorkspace
        className={cn(
          tileClass,
          "border border-dashed border-line-2 text-ink-3 hover:bg-hover hover:text-ink",
        )}
      />
      <span className="flex-1" />
      {update}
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
