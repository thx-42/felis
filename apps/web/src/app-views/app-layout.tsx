import type { Sidebar } from "@felis/shared";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { NewAgentProvider } from "../birth/new-agent.tsx";
import { useDms } from "../dms/queries.ts";
import { useDesktop } from "../kit/device.ts";
import { useMe } from "../onboarding/queries.ts";
import { usePresenceBeat } from "../presence/queries.ts";
import { useRememberSession } from "../sessions/last-seen.ts";
import { rememberPage } from "../settings/return-to.ts";
import { AppShell } from "../shell/app-shell.tsx";
import { DesktopFrame } from "../shell/desktop-frame.tsx";
import { Dock } from "../shell/dock.tsx";
import { useOpenSearch } from "../shell/search-window.tsx";
import { Side } from "../shell/side.tsx";
import { useWhere } from "../shell/where.ts";
import { TourProvider } from "../tour/tour-context.tsx";
import { usePrefetchSidebars, useSidebar } from "./queries.ts";

/** One's own settings, a workspace's or a room's. */
const isSettings = (pathname: string) =>
  pathname === "/settings" ||
  /^\/w\/[^/]+\/(rooms\/[^/]+\/)?settings$/.test(pathname);

/**
 * The bench: code, an artifact and its conversation take the whole screen, with the way back at
 * their top left.
 */
const isWhole = (pathname: string) =>
  /^\/w\/[^/]+\/(code|artifacts\/[^/]+)$/.test(pathname);

/** On a phone, a page opened from another brings its own way back: no bar under it. */
const hidesDock = (pathname: string) =>
  /^\/w\/[^/]+\/(t|goals)\//.test(pathname) || pathname.startsWith("/agents/");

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

/** Conversations with something unread in a space, those silenced left out. */
function useUnreadIn(workspaceId: string, sidebar: Sidebar | undefined) {
  const dms = useDms().data?.dms ?? [];
  const talks = dms.filter(
    (dm) => dm.workspaceId === workspaceId && !dm.muted && dm.unread > 0,
  );
  const rooms = (sidebar?.rooms ?? []).filter(
    (room) =>
      !room.muted &&
      (room.unread > 0 || room.threads.some((thread) => thread.unread > 0)),
  );
  return talks.length + rooms.length;
}

function PhoneDock({
  workspaceId,
  sidebar,
}: {
  workspaceId: string;
  sidebar: Sidebar | undefined;
}) {
  return (
    <Dock
      workspaceId={workspaceId}
      unread={useUnreadIn(workspaceId, sidebar)}
    />
  );
}

/** The column, the page and the phone's bar: every page but the settings. */
function LayoutShell({ pathname }: { pathname: string }) {
  const desktop = useDesktop();
  const openSearch = useOpenSearch();
  const { workspaceId, threadId } = useWhere();
  const sidebar = useSidebar(workspaceId).data;
  const spaces = useMe().data?.workspaces ?? [];
  useRememberSession(sidebar, threadId);
  usePrefetchSidebars(spaces.map(({ id }) => id));
  if (workspaceId === undefined || isWhole(pathname)) {
    return <AppShell main={<Outlet />} />;
  }
  if (desktop) {
    return (
      <AppShell
        side={
          <Side
            workspaceId={workspaceId}
            sidebar={sidebar}
            threadId={threadId}
            onSearch={openSearch}
          />
        }
        main={<Outlet />}
      />
    );
  }
  return (
    <AppShell
      main={<Outlet />}
      dock={
        hidesDock(pathname) ? undefined : (
          <PhoneDock workspaceId={workspaceId} sidebar={sidebar} />
        )
      }
    />
  );
}
