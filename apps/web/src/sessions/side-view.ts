import { useSyncExternalStore } from "react";

const key = "felis-agents-column";
const listeners = new Set<() => void>();
let state: {
  /** The agents show beside the conversation. */
  agents: boolean;
  /** The sessions' window, and what it starts searching for. */
  finder: { query: string } | undefined;
} = {
  agents: globalThis.localStorage?.getItem(key) === "shown",
  finder: undefined,
};

function set(change: Partial<typeof state>): void {
  state = { ...state, ...change };
  globalThis.localStorage?.setItem(key, state.agents ? "shown" : "hidden");
  for (const listener of listeners) listener();
}

/** Finders on screen: none in the code space or an agent talk. */
let mounted = 0;

/** Opens the sessions' window, if this page has one. */
export const openFinder = (query = ""): void => {
  if (mounted > 0) set({ finder: { query } });
};

/** A finder joined the page, or left it: what it asked for goes with it. */
export function mountFinder(): () => void {
  mounted += 1;
  return () => {
    mounted -= 1;
    if (mounted === 0) set({ finder: undefined });
  };
}
export const closeFinder = () => set({ finder: undefined });

export function useSideView() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
