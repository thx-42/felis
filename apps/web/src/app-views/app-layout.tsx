import type { Sidebar, Workspace } from "@felis/shared";
import { Outlet, useParams, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  AgentSettingsSidebar,
  agentSearchSchema,
} from "../agents/agent-tabs.tsx";
import { useAgents } from "../agents/queries.ts";
import { NewAgentProvider } from "../birth/new-agent.tsx";
import { DmSidebar } from "../dms/dm-sidebar.tsx";
import { useDms } from "../dms/queries.ts";
import { totalUnread, unreadByWorkspace } from "../dms/unread.ts";
import { unreadAgentStack } from "../dms/unread-stack.tsx";
import { useMe } from "../onboarding/queries.ts";
import { useNeedsBySpace } from "../panel/needs-badge.tsx";
import { usePresenceBeat } from "../presence/queries.ts";
import { AgentsColumn } from "../sessions/agents-column.tsx";
import { useRememberSession } from "../sessions/last-seen.ts";
import { useSideView } from "../sessions/side-view.ts";
import { rememberPage } from "../settings/return-to.ts";
import { AppShell } from "../shell/app-shell.tsx";
import { DesktopFrame } from "../shell/desktop-frame.tsx";
import { Rail } from "../shell/rail.tsx";
import { TabBar } from "../shell/tab-bar.tsx";
import { UserPanel } from "../shell/user-panel.tsx";
import { useSpace } from "../space/queries.ts";
import { StatusAlert } from "../status/status-alert.tsx";
import { StatusBanner } from "../status/status-banner.tsx";
import { useWorkspaceAccent } from "../theme/workspace-accent.ts";
import { TourProvider } from "../tour/tour-context.tsx";
import { NightlyMark } from "../updates/nightly.tsx";
import { UpdateButton } from "../updates/update-button.tsx";
import { useOpenWorkspace } from "./open-workspace.ts";
import { presentIn } from "./present.ts";
import { usePrefetchSidebars, useRoomUnread, useSidebar } from "./queries.ts";
import { WorkspaceSidebar } from "./workspace-sidebar.tsx";

function param(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function railWorkspace(entry: Workspace) {
  const { id, name, icon, color, cat, avatarUrl } = entry;
  return { id, name, icon, color, cat, avatarUrl };
}

/** Rooms, an agent's settings, or the settings, by the page. */
function LayoutSidebar(props: {
  pathname: string;
  search: unknown;
  workspaceId: string | undefined;
  workspaceName: string;
  workspaceColor: string | undefined;
  sidebar: Parameters<typeof WorkspaceSidebar>[0]["sidebar"];
  /** In the private messages: their column replaces the workspace's. */
  messages: boolean;
  threadId: string | undefined;
}) {
  const { pathname, search, workspaceId } = props;
  const settingsOf = /^\/agents\/([^/]+)/.exec(pathname)?.[1];
  const tab = agentSearchSchema.parse(search).tab ?? "profile";
  if (settingsOf !== undefined) {
    return <AgentSettingsSidebar agentId={settingsOf} tab={tab} />;
  }
  if (props.messages || workspaceId === undefined) {
    return <DmSidebar threadId={props.threadId} />;
  }
  return (
    <WorkspaceSidebar
      workspaceId={workspaceId}
      workspaceName={props.workspaceName}
      workspaceColor={props.workspaceColor}
      sidebar={props.sidebar}
    />
  );
}

/** One's own settings, a workspace's or a room's. */
const isSettings = (pathname: string) =>
  pathname === "/settings" ||
  /^\/w\/[^/]+\/(rooms\/[^/]+\/)?settings$/.test(pathname);

export function AppLayout() {
  const address = useRouterState({
    select: (state) => state.location.pathname,
  });
  // The page on screen: the address is ahead of it while the next one loads.
  const pathname = useRouterState({
    select: (state) => state.matches.at(-1)?.pathname ?? address,
  });
  const me = useMe();
  usePresenceBeat();
  const href = useRouterState({ select: (state) => state.location.href });
  useEffect(() => {
    if (!isSettings(address)) rememberPage(href);
  }, [address, href]);
  return (
    <NewAgentProvider>
      <TourProvider>
        <DesktopFrame userId={me.data?.user.id}>
          {/* The settings and the device approval take the whole screen. */}
          {isSettings(pathname) || pathname === "/device" ? (
            <Outlet />
          ) : (
            <LayoutShell pathname={pathname} />
          )}
        </DesktopFrame>
      </TourProvider>
    </NewAgentProvider>
  );
}

/** Private and room unread added up, per workspace. */
function useUnread(
  dms: Parameters<typeof unreadByWorkspace>[0],
): Record<string, number> {
  const rooms = useRoomUnread();
  const total: Record<string, number> = { ...unreadByWorkspace(dms) };
  for (const [id, count] of Object.entries(rooms)) {
    total[id] = (total[id] ?? 0) + count;
  }
  return total;
}

/** Where one is: in a workspace, or in the private messages, outside any. */
function useWhere(pathname: string) {
  const params = useParams({ strict: false });
  const dms = useDms().data?.dms ?? [];
  const threadId = param(params.threadId);
  const dm = dms.find((entry) =>
    entry.threads.some((thread) => thread.id === threadId),
  );
  const urlWorkspace = param(params.workspaceId);
  // One's own space lives beside the private messages, outside the workspaces.
  const own = useSpace()?.id;
  const messages =
    dm !== undefined ||
    pathname === "/messages" ||
    pathname === "/agents" ||
    (urlWorkspace !== undefined && urlWorkspace === own);
  return {
    dms,
    dm,
    threadId,
    messages,
    urlWorkspace,
    workspaceId: messages ? undefined : urlWorkspace,
  };
}

/** The column at the right, when asked for: who one talks with. */
function rightColumn(
  where: ReturnType<typeof useWhere>,
  sidebar: Sidebar | undefined,
) {
  const { dm, threadId, workspaceId } = where;
  if (threadId === undefined) return undefined;
  const room = sidebar?.rooms.find(
    (entry) =>
      entry.mainThreadId === threadId ||
      entry.threads.some((candidate) => candidate.id === threadId),
  );
  const home = dm?.workspaceId ?? workspaceId;
  if ((dm === undefined && room === undefined) || home === undefined) {
    return undefined;
  }
  return (
    <AgentsColumn
      workspaceId={home}
      agentId={dm?.agentId}
      members={presentIn(room, sidebar?.members ?? [])}
    />
  );
}

/** What is kept ahead and behind: every sidebar loaded, each room's last session. */
function useWorkspaceMemory(
  sidebar: Sidebar | undefined,
  threadId: string | undefined,
  workspaces: readonly { id: string }[],
): void {
  useRememberSession(sidebar, threadId);
  usePrefetchSidebars(workspaces.map((entry) => entry.id));
}

/**
 * In place of the sidebar, the code space brings its column of projects
 * (D-218) and an artifact's page its conversation (D-241).
 */
const bringsItsColumn = /^\/w\/[^/]+\/(code|artifacts\/[^/]+)$/;

/** The search parameters of the page on screen, not of the one loading. */
const usePageSearch = () =>
  useRouterState({ select: (state) => state.matches.at(-1)?.search ?? {} });

type Dms = Parameters<typeof unreadByWorkspace>[0];

/** What waits in one's own space, which the private messages lead to. */
function useOwnNeeds(): number {
  return useNeedsBySpace()[useSpace()?.id ?? ""] ?? 0;
}

function LayoutRail(props: {
  workspaces: ReturnType<typeof railWorkspace>[];
  dms: Dms;
  inMessages: boolean;
  activeWorkspaceId: string | undefined;
  /** The page has no column of ours to show an update in. */
  ownColumn: boolean;
}) {
  const agents = useAgents();
  return (
    <Rail
      workspaces={props.workspaces}
      opener={useOpenWorkspace()}
      needsByWorkspace={useNeedsBySpace()}
      ownNeeds={useOwnNeeds()}
      inMessages={props.inMessages}
      account={<UserPanel />}
      update={
        <>
          <NightlyMark />
          {props.ownColumn ? <UpdateButton narrow /> : null}
          <StatusAlert
            workspaceId={props.activeWorkspaceId ?? props.workspaces[0]?.id}
          />
        </>
      }
      unreadByWorkspace={useUnread(props.dms)}
      unreadAgents={unreadAgentStack(props.dms, agents.data?.agents ?? [])}
      activeWorkspaceId={props.activeWorkspaceId}
    />
  );
}

function LayoutTabBar(props: { workspaceId: string | undefined; dms: Dms }) {
  return (
    <TabBar
      workspaceId={props.workspaceId}
      messagesUnread={totalUnread(props.dms)}
      ownNeeds={useOwnNeeds()}
    />
  );
}

/** Rail, sidebar, page and members: every page but the settings. */
function LayoutShell({ pathname }: { pathname: string }) {
  const { agents: agentsShown } = useSideView();
  const { t } = useTranslation("shell");
  const where = useWhere(pathname);
  const { dms, workspaceId, messages } = where;
  const me = useMe();
  const sidebar = useSidebar(where.urlWorkspace);
  const search = usePageSearch();
  const mine = me.data?.workspaces ?? [];
  const workspace = mine.find((entry) => entry.id === workspaceId);
  const workspaces = mine.map(railWorkspace);
  useWorkspaceMemory(sidebar.data, where.threadId, workspaces);
  useWorkspaceAccent(workspace?.color);
  const ownColumn = bringsItsColumn.test(pathname);
  // An open artifact takes the right column's place (D-121).
  const right =
    !agentsShown || ("artifact" in search && search.artifact)
      ? undefined
      : rightColumn(where, sidebar.data);
  return (
    <AppShell
      rail={
        <LayoutRail
          workspaces={workspaces}
          dms={dms}
          inMessages={messages && pathname !== "/agents"}
          activeWorkspaceId={workspaceId}
          ownColumn={ownColumn}
        />
      }
      {...(ownColumn
        ? {}
        : {
            sidebar: (
              <LayoutSidebar
                pathname={pathname}
                search={search}
                messages={messages}
                threadId={where.threadId}
                workspaceId={workspaceId}
                workspaceName={workspace?.name ?? ""}
                workspaceColor={workspace?.color}
                sidebar={sidebar.data}
              />
            ),
          })}
      footer={<UpdateButton />}
      banner={<StatusBanner workspaceId={workspaceId ?? mine[0]?.id} />}
      main={
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      }
      {...(right === undefined
        ? {}
        : {
            members: right,
            membersLabel: t("side.agents"),
          })}
      tabBar={
        pathname.includes("/t/") ? undefined : (
          <LayoutTabBar workspaceId={workspaceId} dms={dms} />
        )
      }
    />
  );
}
