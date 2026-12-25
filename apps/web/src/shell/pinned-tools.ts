import { useSyncExternalStore } from "react";
import { z } from "zod";

const pinnedKey = "felis.pinnedTools";
/** What the column shows before one has chosen. */
const initial = ["agenda", "library", "tasks"];
const listeners = new Set<() => void>();
const pinnedSchema = z.array(z.string());

function read(): string {
  return globalThis.localStorage?.getItem(pinnedKey) ?? JSON.stringify(initial);
}

function parse(raw: string): readonly string[] {
  try {
    return pinnedSchema.parse(JSON.parse(raw));
  } catch {
    // A value another version wrote: the first choice shows again.
    return initial;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  globalThis.addEventListener?.("storage", listener);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener?.("storage", listener);
  };
}

/** The tools pinned to the column, on this device (D-132). */
export function usePinnedTools(): readonly string[] {
  return parse(useSyncExternalStore(subscribe, read, read));
}

/** Pins a tool to the column, or takes it off. */
export function togglePin(key: string): void {
  const pinned = parse(read());
  const next = pinned.includes(key)
    ? pinned.filter((one) => one !== key)
    : [...pinned, key];
  globalThis.localStorage?.setItem(pinnedKey, JSON.stringify(next));
  for (const listener of listeners) listener();
}
