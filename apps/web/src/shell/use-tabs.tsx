import { useRouter, useRouterState } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { v4 as uuid } from "uuid";
import {
  activateTab,
  activeTab,
  closeTab,
  cycleTab,
  duplicateTab,
  focusOrReplace,
  followNavigation,
  initialTabs,
  loadTabs,
  openTab,
  renameTab,
  saveTabs,
  type TabsState,
} from "./tabs-model.ts";

export type TabsApi = {
  state: TabsState;
  /** In a new tab, or back to the tab that shows it, or in the current tab. */
  open: (href: string, inNewTab: boolean) => void;
  activate: (id: string) => void;
  duplicate: () => void;
  rename: (id: string, name: string) => void;
  close: (id: string) => void;
  cycle: (delta: number) => void;
};

const TabsContext = createContext<TabsApi | null>(null);

// Not crypto.randomUUID: a phone on plain http has none, and the app stopped there.
const newId = () => uuid();

const storageKey = (userId: string) => `felis.tabs.${userId}`;

/**
 * The open tabs of one person, kept in step with the router and saved locally.
 * Mounted before the person is known, so the page under it never remounts.
 */
export function TabsProvider({
  userId,
  children,
}: {
  userId: string | undefined;
  children: ReactNode;
}) {
  const router = useRouter();
  const href = useRouterState({ select: (state) => state.location.href });
  const current = useRef(href);
  current.current = href;
  const [state, setState] = useState(() => initialTabs(href, newId));
  const [loadedFor, setLoadedFor] = useState<string>();

  // Once the person is known, their saved tabs come back; this page stays.
  useEffect(() => {
    if (userId === undefined) return;
    const saved = loadTabs(localStorage, storageKey(userId));
    setState(
      saved === undefined
        ? initialTabs(current.current, newId)
        : followNavigation(saved, current.current),
    );
    setLoadedFor(userId);
  }, [userId]);

  // A link, the back button or a reload: the active tab follows.
  useEffect(() => {
    setState((tabs) => followNavigation(tabs, href));
  }, [href]);

  useEffect(() => {
    if (loadedFor !== undefined) {
      saveTabs(localStorage, storageKey(loadedFor), state);
    }
  }, [loadedFor, state]);

  const api = useMemo<TabsApi>(() => {
    const go = (next: TabsState) => {
      setState(next);
      const target = activeTab(next).href;
      if (target !== href) router.history.push(target);
    };
    return {
      state,
      open: (target, inNewTab) =>
        go(
          inNewTab
            ? openTab(state, target, newId)
            : focusOrReplace(state, target),
        ),
      activate: (id) => go(activateTab(state, id)),
      duplicate: () => go(duplicateTab(state, newId)),
      rename: (id, name) => go(renameTab(state, id, name)),
      close: (id) => go(closeTab(state, id)),
      cycle: (delta) => go(cycleTab(state, delta)),
    };
  }, [state, href, router]);

  return <TabsContext.Provider value={api}>{children}</TabsContext.Provider>;
}

export function useTabs(): TabsApi {
  const api = useContext(TabsContext);
  if (api === null) throw new Error("useTabs is used outside TabsProvider");
  return api;
}
