import type { AgentAppearance } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AddWorkspace } from "../app-views/add-workspace.tsx";
import { type UnreadAgentEntry, UnreadStack } from "../dms/unread-stack.tsx";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { NeedsBadge } from "../panel/needs-badge.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import {
  RailWorkspaces,
  tileActiveClass,
  tileClass,
} from "./rail-workspaces.tsx";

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

function MessagesLink({
  current,
  needs,
}: {
  current: boolean;
  /** Waiting in one's own space, which this column opens. */
  needs: number;
}) {
  const { t } = useTranslation("shell");
  const label = t("rail.messages");
  return (
    <Link
      to="/messages"
      aria-label={label}
      title={label}
      data-tour={current ? undefined : "dm"}
      aria-current={current ? "page" : undefined}
      className={cn(
        tileClass,
        "bg-raised text-ink-2 hover:bg-hover hover:text-ink",
        current && cn(tileActiveClass, "text-ink"),
      )}
    >
      <LineIcon d={messagesIcon} />
      <span className="absolute -bottom-1 -right-1">
        <NeedsBadge count={needs} />
      </span>
    </Link>
  );
}

export function Rail({
  workspaces,
  activeWorkspaceId,
  inMessages = false,
  unreadByWorkspace = {},
  unreadAgents = [],
  needsByWorkspace = {},
  ownNeeds = 0,
  opener,
  update,
  account,
}: {
  workspaces: readonly RailWorkspace[];
  activeWorkspaceId?: string | undefined;
  /** In the private messages, which are in no workspace. */
  inMessages?: boolean;
  unreadByWorkspace?: Readonly<Record<string, number>>;
  unreadAgents?: readonly UnreadAgentEntry[];
  needsByWorkspace?: Readonly<Record<string, number>>;
  ownNeeds?: number;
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
      className="flex h-full min-h-0 w-16 flex-none flex-col items-center gap-2.5 border-r border-line bg-(--sidebar) py-3"
    >
      <MessagesLink current={inMessages} needs={ownNeeds} />
      <span aria-hidden="true" className="my-0.5 h-px w-7 bg-line" />
      <UnreadStack entries={unreadAgents} />
      {unreadAgents.length === 0 ? null : (
        <span aria-hidden="true" className="my-0.5 h-px w-7 bg-line" />
      )}
      <div
        data-rail-scroll
        className="flex min-h-0 w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <RailWorkspaces
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          unreadByWorkspace={unreadByWorkspace}
          needsByWorkspace={needsByWorkspace}
          opener={opener}
        />
        <AddWorkspace
          className={cn(
            tileClass,
            "border border-dashed border-line-2 text-ink-3 hover:bg-hover hover:text-ink",
          )}
        />
      </div>
      {update}
      <Link
        to="/settings"
        search={{}}
        aria-label={t("user.settings")}
        title={t("user.settings")}
        className={cn(tileClass, "text-ink-2 hover:bg-hover hover:text-ink")}
      >
        <LineIcon d={icons.settings} />
      </Link>
      {account}
    </nav>
  );
}
