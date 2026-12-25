import { z } from "zod";

/** A same-origin app path: starts with "/" but not "//", at most 2000 chars. */
export const tabHrefSchema: z.ZodType<string> = z
  .string()
  .max(2000)
  .refine((href) => href.startsWith("/") && !href.startsWith("//"));

export const MAX_TABS = 20;
export const tabNameLength = 80;

const tabSchema = z.object({
  id: z.string().min(1).max(64),
  href: tabHrefSchema,
  /** Typed by the person; without it the tab says where it is. */
  name: z.string().min(1).max(tabNameLength).optional(),
});

export const tabsStateSchema = z
  .object({
    tabs: z.array(tabSchema).min(1).max(MAX_TABS),
    activeId: z.string(),
  })
  .refine((state) => state.tabs.some((tab) => tab.id === state.activeId));

export type Tab = { id: string; href: string; name?: string | undefined };
export type TabsState = { tabs: Tab[]; activeId: string };

export function activeTab(state: TabsState): Tab {
  const tab = state.tabs.find((entry) => entry.id === state.activeId);
  if (tab === undefined) {
    throw new Error(`No tab matches activeId "${state.activeId}"`);
  }
  return tab;
}

/** One tab showing href. */
export function initialTabs(href: string, newId: () => string): TabsState {
  const id = newId();
  return { tabs: [{ id, href }], activeId: id };
}

/**
 * The app navigated (link, back button...): the active tab now shows href.
 * Returns the same object when nothing changes.
 */
export function followNavigation(state: TabsState, href: string): TabsState {
  if (activeTab(state).href === href) return state;
  return {
    ...state,
    tabs: state.tabs.map((tab) =>
      tab.id === state.activeId ? { ...tab, href } : tab,
    ),
  };
}

/**
 * Opens href in a new tab placed last, and activates it.
 * At MAX_TABS, behaves like focusOrReplace.
 */
export function openTab(
  state: TabsState,
  href: string,
  newId: () => string,
): TabsState {
  if (state.tabs.length >= MAX_TABS) return focusOrReplace(state, href);
  const id = newId();
  return { tabs: [...state.tabs, { id, href }], activeId: id };
}

/** Names a tab; an empty name gives it back the one of its page. */
export function renameTab(
  state: TabsState,
  id: string,
  name: string,
): TabsState {
  const typed = name.trim().slice(0, tabNameLength);
  return {
    ...state,
    tabs: state.tabs.map((tab) => {
      if (tab.id !== id) return tab;
      const { name: _previous, ...rest } = tab;
      return typed === "" ? rest : { ...rest, name: typed };
    }),
  };
}

/**
 * If a tab already shows exactly href, activate it;
 * otherwise the active tab shows href.
 */
export function focusOrReplace(state: TabsState, href: string): TabsState {
  const existing = state.tabs.find((tab) => tab.href === href);
  if (existing !== undefined) {
    if (existing.id === state.activeId) return state;
    return { ...state, activeId: existing.id };
  }
  return followNavigation(state, href);
}

/**
 * Closes a tab. The last remaining tab is never closed (same object returned).
 * Closing the active tab activates its left neighbour, or the new first tab
 * if it was first. Unknown id: same object.
 */
export function closeTab(state: TabsState, id: string): TabsState {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index === -1 || state.tabs.length === 1) return state;
  const tabs = state.tabs.filter((_, position) => position !== index);
  if (id !== state.activeId) return { ...state, tabs };
  const neighbour = state.tabs[index - 1] ?? state.tabs[index + 1];
  if (neighbour === undefined) return state;
  return { tabs, activeId: neighbour.id };
}

export function activateTab(state: TabsState, id: string): TabsState {
  if (id === state.activeId) return state;
  if (!state.tabs.some((tab) => tab.id === id)) return state;
  return { ...state, activeId: id };
}

/** Activates the tab delta positions away, wrapping around (delta = 1 or -1). */
export function cycleTab(state: TabsState, delta: number): TabsState {
  const index = state.tabs.findIndex((tab) => tab.id === state.activeId);
  if (index === -1) return state;
  const length = state.tabs.length;
  const next = (((index + delta) % length) + length) % length;
  const tab = state.tabs[next];
  if (next === index || tab === undefined) return state;
  return { ...state, activeId: tab.id };
}

/**
 * Reads saved tabs; undefined when absent, not JSON, or invalid against
 * tabsStateSchema (never throws).
 */
export function loadTabs(
  storage: Pick<Storage, "getItem">,
  key: string,
): TabsState | undefined {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    // Storage can be unavailable (disabled, sandboxed): tabs stay optional.
    return undefined;
  }
  if (raw === null) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const result = tabsStateSchema.safeParse(parsed);
  return result.success ? result.data : undefined;
}

export function saveTabs(
  storage: Pick<Storage, "setItem">,
  key: string,
  state: TabsState,
): void {
  storage.setItem(key, JSON.stringify(state));
}
