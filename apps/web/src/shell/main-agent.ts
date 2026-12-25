import { useSyncExternalStore } from "react";

const key = "felis.mainAgent";
const listeners = new Set<() => void>();
const read = () => globalThis.localStorage?.getItem(key) ?? "";

function subscribe(listener: () => void) {
  listeners.add(listener);
  globalThis.addEventListener?.("storage", listener);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener?.("storage", listener);
  };
}

/** The agent always one tap away on this device; one's personal agent until chosen. */
export function useMainAgentId(): string {
  return useSyncExternalStore(subscribe, read, () => "");
}

export function setMainAgentId(id: string): void {
  globalThis.localStorage?.setItem(key, id);
  for (const listener of listeners) listener();
}
